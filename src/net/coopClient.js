// Drop Defence v3.0 — Cloudflare Durable Object WebSocket Co-op Client (Desktop + Mobile Cross-Play)

const DEFAULT_RELAY_WS = 'wss://drop-defence-relay.area977.workers.dev/ws';
const SESSION_STORAGE_KEY = 'dd_coop_session_id';
const HEARTBEAT_INTERVAL_MS = 8000;
const STUCK_WATCHDOG_MS = 18000;

export function normalizeRoomCode(raw) {
  return String(raw || '')
    .normalize('NFKC')
    .replace(/[^0-9]/g, '')
    .slice(0, 4);
}

export function generateRoomCode() {
  return String(1000 + Math.floor(Math.random() * 9000));
}

export function getRelayUrl() {
  if (typeof window === 'undefined') return DEFAULT_RELAY_WS;
  const params = new URLSearchParams(window.location.search);
  const override = params.get('relay');
  if (override && /^wss?:\/\//i.test(override)) {
    return override;
  }
  return DEFAULT_RELAY_WS;
}

export function getInviteRoomFromUrl() {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const code = normalizeRoomCode(params.get('room'));
  return code.length === 4 ? code : '';
}

export function buildInviteUrl(code) {
  const clean = normalizeRoomCode(code);
  if (typeof window === 'undefined') return `?room=${clean}`;
  const url = new URL(window.location.href);
  url.searchParams.set('room', clean);
  return url.toString();
}

export function getOrCreateSessionId() {
  if (typeof sessionStorage === 'undefined') {
    return `s-${Math.random().toString(36).slice(2, 10)}`;
  }
  let id = sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!id || id.length < 6) {
    id = `dd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, id);
    } catch {}
  }
  return id;
}

export class CoopClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.ws = null;
    this.code = '';
    this.role = ''; // 'host' | 'join'
    this.sessionId = getOrCreateSessionId();
    this.seq = 0;
    this.manualClose = false;
    this.inMatch = false;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this.heartbeatTimer = null;
    this.livenessTimer = null;
    this.lastPingAt = 0;
    this.lastRxAt = 0;
    this.rttMs = null;

    this._onForeground = () => {
      if (this.manualClose || !this.code || !this.role) return;
      if (!this.isOpen) {
        this._scheduleReconnect(80, true);
        return;
      }
      const rxSnapshot = this.lastRxAt;
      this.lastPingAt = Date.now();
      try {
        this.ws.send('ping');
      } catch {
        this._scheduleReconnect(80, true);
        return;
      }
      if (this.livenessTimer) clearTimeout(this.livenessTimer);
      const probedWs = this.ws;
      this.livenessTimer = setTimeout(() => {
        this.livenessTimer = null;
        if (this.ws !== probedWs || this.manualClose) return;
        if (this.lastRxAt <= rxSnapshot) {
          try {
            probedWs.close(4001, 'foreground-stale');
          } catch {}
        }
      }, 3500);
    };

    this._onVisibility = () => {
      if (document.visibilityState === 'visible') {
        this._onForeground();
      }
    };
    this._onPageShow = () => {
      this._onForeground();
    };
    this._onOnline = () => {
      this._onForeground();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this._onPageShow);
      window.addEventListener('online', this._onOnline);
    }
  }

  get isOpen() {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  connect({ code, role, resume = false }) {
    const cleanCode = normalizeRoomCode(code);
    if (cleanCode.length !== 4) {
      this.handlers.onError?.({ code: 'bad-code', message: '請輸入 4 位數字房碼' });
      return;
    }
    if (role !== 'host' && role !== 'join') return;

    this.manualClose = false;
    this._clearTimers();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }

    this.code = cleanCode;
    this.role = role;
    const base = getRelayUrl();
    const sep = base.includes('?') ? '&' : '?';
    const url =
      `${base}${sep}code=${encodeURIComponent(cleanCode)}` +
      `&role=${encodeURIComponent(role)}` +
      `&sessionId=${encodeURIComponent(this.sessionId)}` +
      (resume ? '&resume=1' : '');

    this.handlers.onStatus?.(resume ? '正在重新連線…' : '正在連線至伺服器…');

    let ws;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      this.handlers.onError?.({ code: 'ws-error', message: `無法建立連線：${err?.message || err}` });
      return;
    }
    this.ws = ws;
    this.lastRxAt = Date.now();

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this.lastRxAt = Date.now();
      this._startHeartbeat();
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.lastRxAt = Date.now();
      const raw = String(ev.data);
      if (raw === 'pong') {
        if (this.lastPingAt > 0) {
          this.rttMs = Math.max(1, Date.now() - this.lastPingAt);
          this.lastPingAt = 0;
          this.handlers.onRtt?.(this.rttMs);
        }
        return;
      }
      if (raw === 'ping') return;

      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      this._handleMessage(msg);
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.handlers.onStatus?.('連線異常，準備重連…');
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this._stopHeartbeat();
      this.ws = null;
      if (this.manualClose) return;
      // Do not auto-reconnect on definitive rejection codes
      if (ev.code >= 4002 && ev.code <= 4009) {
        return;
      }
      if (this.code && this.role) {
        this._scheduleReconnect(Math.min(4000, 600 * Math.pow(1.5, this.reconnectAttempts)), true);
      }
    };
  }

  _handleMessage(msg) {
    const tag = msg.t || msg.type;
    switch (tag) {
      case '_ready':
        this.handlers.onReady?.(msg);
        break;
      case '_waiting_host':
        this.handlers.onWaitingHost?.(msg);
        break;
      case '_start':
        this.inMatch = true;
        this.handlers.onStart?.(msg);
        break;
      case '_resumed':
        this.inMatch = msg.phase !== 'ended';
        this.handlers.onResumed?.(msg);
        break;
      case '_peer_reconnecting':
        this.handlers.onPeerReconnecting?.(msg);
        break;
      case '_peer_reconnected':
        this.handlers.onPeerReconnected?.(msg);
        break;
      case '_peer_disconnected':
        this.handlers.onPeerDisconnected?.(msg);
        break;
      case '_error':
        this.handlers.onError?.(msg);
        break;
      case 'coop_action':
        this.handlers.onAction?.(msg);
        break;
      case 'coop_sync':
        this.handlers.onSync?.(msg);
        break;
      case 'coop_ghost':
        this.handlers.onGhost?.(msg);
        break;
      case 'coop_ready':
        this.handlers.onPeerReady?.(msg);
        break;
      case 'coop_match_end':
        this.handlers.onMatchEnd?.(msg);
        break;
      case 'rematch_request':
        this.handlers.onRematchRequest?.(msg);
        break;
      case 'opponent_left':
        this.handlers.onOpponentLeft?.(msg);
        break;
      case 'forfeit':
        this.handlers.onOpponentLeft?.({ reason: msg.reason || '隊友已退出' });
        break;
      default:
        break;
    }
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (!this.isOpen) return;
      const now = Date.now();
      if (this.lastRxAt > 0 && now - this.lastRxAt > STUCK_WATCHDOG_MS) {
        try {
          this.ws?.close(4001, 'watchdog');
        } catch {}
        return;
      }
      this.lastPingAt = now;
      try {
        this.ws.send('ping');
      } catch {}
    }, HEARTBEAT_INTERVAL_MS);
  }

  _stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  _scheduleReconnect(delayMs, resume = true) {
    if (this.reconnectTimer || this.manualClose) return;
    this.reconnectAttempts += 1;
    this.handlers.onStatus?.(`連線中斷，重連中（第 ${this.reconnectAttempts} 次）…`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualClose || !this.code || !this.role) return;
      this.connect({ code: this.code, role: this.role, resume });
    }, delayMs);
  }

  _clearTimers() {
    this._stopHeartbeat();
    if (this.livenessTimer) {
      clearTimeout(this.livenessTimer);
      this.livenessTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  sendJson(obj) {
    if (!this.isOpen) return false;
    try {
      this.ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  sendAction(action, payload = {}) {
    return this.sendJson({
      type: 'coop_action',
      action,
      seq: ++this.seq,
      payload,
    });
  }

  sendSync(snap, events = [], full = false) {
    if (!this.isOpen) return false;
    if (!full && this.ws.bufferedAmount > 48000) return false;
    return this.sendJson({
      type: 'coop_sync',
      full: !!full,
      snap,
      events,
    });
  }

  sendGhost(ghost) {
    return this.sendJson({
      type: 'coop_ghost',
      ...ghost,
    });
  }

  sendReady(ready) {
    return this.sendJson({
      type: 'coop_ready',
      ready: !!ready,
    });
  }

  sendMatchEnd(outcome) {
    return this.sendJson({
      type: 'coop_match_end',
      outcome: outcome === 'victory' ? 'victory' : 'defeat',
    });
  }

  requestRematch() {
    return this.sendJson({ type: 'rematch_request' });
  }

  leave() {
    this.manualClose = true;
    this.inMatch = false;
    this._clearTimers();
    if (this.isOpen) {
      try {
        this.ws.send(JSON.stringify({ type: 'leave' }));
      } catch {}
    }
    const ws = this.ws;
    this.ws = null;
    this.code = '';
    this.role = '';
    if (ws) {
      setTimeout(() => {
        try {
          ws.close(1000, 'leave');
        } catch {}
      }, 60);
    }
  }

  dispose() {
    this.leave();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', this._onPageShow);
      window.removeEventListener('online', this._onOnline);
    }
  }
}
