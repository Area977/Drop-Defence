import { DurableObject } from "cloudflare:workers";

const LOBBY_GRACE_MS = 90_000;
const MATCH_GRACE_MS = 20_000;
const ENDED_TTL_MS = 300_000;
const STALE_SOCKET_MS = 45_000;
const MAX_MESSAGE_BYTES = 32768;
const ALLOWED_MONSTERS = new Set(["goblin", "orc", "slime", "bat"]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function normalizeCode(raw) {
  return String(raw || "")
    .normalize("NFKC")
    .replace(/[^0-9]/g, "");
}

function newSeed() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] & 0x7fffffff) || 1;
}

function clampFinite(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export class DropDefenceRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          code TEXT NOT NULL DEFAULT '',
          phase TEXT NOT NULL DEFAULT 'empty',
          host_session TEXT,
          guest_session TEXT,
          match_seed INTEGER,
          host_disconnected_at INTEGER,
          guest_disconnected_at INTEGER,
          rematch_host INTEGER NOT NULL DEFAULT 0,
          rematch_guest INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL DEFAULT 0
        )
      `);
      this.ctx.storage.sql.exec(
        "INSERT OR IGNORE INTO room_state (id, phase, updated_at) VALUES (1, 'empty', 0)"
      );
    });
  }

  _getState() {
    const rows = this.ctx.storage.sql
      .exec("SELECT * FROM room_state WHERE id = 1")
      .toArray();
    if (rows.length) return rows[0];
    return {
      id: 1,
      code: "",
      phase: "empty",
      host_session: null,
      guest_session: null,
      match_seed: null,
      host_disconnected_at: null,
      guest_disconnected_at: null,
      rematch_host: 0,
      rematch_guest: 0,
      updated_at: 0,
    };
  }

  _saveState(patch) {
    const cur = this._getState();
    const next = {
      code: patch.code !== undefined ? patch.code : cur.code,
      phase: patch.phase !== undefined ? patch.phase : cur.phase,
      host_session: patch.host_session !== undefined ? patch.host_session : cur.host_session,
      guest_session: patch.guest_session !== undefined ? patch.guest_session : cur.guest_session,
      match_seed: patch.match_seed !== undefined ? patch.match_seed : cur.match_seed,
      host_disconnected_at:
        patch.host_disconnected_at !== undefined
          ? patch.host_disconnected_at
          : cur.host_disconnected_at,
      guest_disconnected_at:
        patch.guest_disconnected_at !== undefined
          ? patch.guest_disconnected_at
          : cur.guest_disconnected_at,
      rematch_host: patch.rematch_host !== undefined ? patch.rematch_host : cur.rematch_host,
      rematch_guest: patch.rematch_guest !== undefined ? patch.rematch_guest : cur.rematch_guest,
      updated_at: patch.updated_at !== undefined ? patch.updated_at : Date.now(),
    };
    this.ctx.storage.sql.exec(
      `UPDATE room_state SET
        code = ?,
        phase = ?,
        host_session = ?,
        guest_session = ?,
        match_seed = ?,
        host_disconnected_at = ?,
        guest_disconnected_at = ?,
        rematch_host = ?,
        rematch_guest = ?,
        updated_at = ?
      WHERE id = 1`,
      next.code,
      next.phase,
      next.host_session,
      next.guest_session,
      next.match_seed,
      next.host_disconnected_at,
      next.guest_disconnected_at,
      next.rematch_host,
      next.rematch_guest,
      next.updated_at
    );
    return next;
  }

  _resetRoom() {
    return this._saveState({
      code: "",
      phase: "empty",
      host_session: null,
      guest_session: null,
      match_seed: null,
      host_disconnected_at: null,
      guest_disconnected_at: null,
      rematch_host: 0,
      rematch_guest: 0,
      updated_at: Date.now(),
    });
  }

  _getAttachment(ws) {
    try {
      return ws.deserializeAttachment() || {};
    } catch (_) {
      return {};
    }
  }

  _isStale(ws, now = Date.now()) {
    if (!ws || ws.readyState !== 1) return true;
    const att = this._getAttachment(ws);
    let last = Number(att.opened) || 0;
    try {
      const ts = this.ctx.getWebSocketAutoResponseTimestamp(ws);
      if (ts && typeof ts.getTime === "function") {
        last = Math.max(last, ts.getTime());
      }
    } catch (_) {}
    return last > 0 && now - last > STALE_SOCKET_MS;
  }

  _liveSockets() {
    const out = { host: [], join: [] };
    for (const ws of this.ctx.getWebSockets()) {
      const att = this._getAttachment(ws);
      if (att.reject || att.done || att.replaced) continue;
      if (ws.readyState !== 1) continue;
      if (att.role === "host") out.host.push(ws);
      else if (att.role === "join") out.join.push(ws);
    }
    return out;
  }

  _retire(ws, closeCode = 4000, reason = "replaced") {
    const att = this._getAttachment(ws);
    att.done = true;
    att.replaced = true;
    try {
      ws.serializeAttachment(att);
    } catch (_) {}
    try {
      ws.close(closeCode, reason);
    } catch (_) {}
  }

  _send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch (_) {}
  }

  _reject(server, client, errCode, message, closeCode = 4000) {
    this.ctx.acceptWebSocket(server);
    try {
      server.serializeAttachment({ reject: true, done: true, opened: Date.now() });
    } catch (_) {}
    this._send(server, { t: "_error", code: errCode, message });
    try {
      server.close(closeCode, errCode);
    } catch (_) {}
    return new Response(null, { status: 101, webSocket: client });
  }

  async _scheduleNextAlarm(st) {
    const deadlines = [];
    if (st.phase === "waiting" && st.host_disconnected_at) {
      deadlines.push(st.host_disconnected_at + LOBBY_GRACE_MS);
    }
    if (st.phase === "playing") {
      if (st.host_disconnected_at) {
        deadlines.push(st.host_disconnected_at + MATCH_GRACE_MS);
      }
      if (st.guest_disconnected_at) {
        deadlines.push(st.guest_disconnected_at + MATCH_GRACE_MS);
      }
    }
    if (st.phase === "ended") {
      deadlines.push((st.updated_at || Date.now()) + ENDED_TTL_MS);
    }
    if (deadlines.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const nextTs = Math.max(Date.now() + 250, Math.min(...deadlines));
    await this.ctx.storage.setAlarm(nextTs);
  }

  _startMatch(hosts, guests, extra = {}) {
    const seed = newSeed();
    const st = this._saveState({
      phase: "playing",
      match_seed: seed,
      host_disconnected_at: null,
      guest_disconnected_at: null,
      rematch_host: 0,
      rematch_guest: 0,
    });
    for (const h of hosts) {
      this._send(h, { t: "_start", seed, role: "host", ...extra });
    }
    for (const g of guests) {
      this._send(g, { t: "_start", seed, role: "join", ...extra });
    }
    return st;
  }

  _handleDisconnect(ws) {
    const att = this._getAttachment(ws);
    if (att.reject || att.done || att.replaced) return;
    att.done = true;
    try {
      ws.serializeAttachment(att);
    } catch (_) {}

    const now = Date.now();
    const st = this._getState();
    const live = this._liveSockets();

    if (att.role === "host" && live.host.length === 0) {
      if (st.phase === "waiting") {
        const next = this._saveState({ host_disconnected_at: now });
        for (const g of live.join) {
          this._send(g, {
            t: "_waiting_host",
            code: st.code,
            graceMs: LOBBY_GRACE_MS,
          });
        }
        return this._scheduleNextAlarm(next);
      }
      if (st.phase === "playing") {
        const next = this._saveState({ host_disconnected_at: now });
        for (const g of live.join) {
          this._send(g, {
            t: "_peer_reconnecting",
            role: "host",
            graceMs: MATCH_GRACE_MS,
          });
        }
        return this._scheduleNextAlarm(next);
      }
      if (st.phase === "ended") {
        const next = this._saveState({ host_disconnected_at: now });
        for (const g of live.join) {
          this._send(g, { type: "opponent_left" });
        }
        return this._scheduleNextAlarm(next);
      }
    } else if (att.role === "join" && live.join.length === 0) {
      if (st.phase === "waiting") {
        const next = this._saveState({ guest_disconnected_at: now });
        return this._scheduleNextAlarm(next);
      }
      if (st.phase === "playing") {
        const next = this._saveState({ guest_disconnected_at: now });
        for (const h of live.host) {
          this._send(h, {
            t: "_peer_reconnecting",
            role: "join",
            graceMs: MATCH_GRACE_MS,
          });
        }
        return this._scheduleNextAlarm(next);
      }
      if (st.phase === "ended") {
        const next = this._saveState({ guest_disconnected_at: now });
        for (const h of live.host) {
          this._send(h, { type: "opponent_left" });
        }
        return this._scheduleNextAlarm(next);
      }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const code = normalizeCode(url.searchParams.get("code"));
    const role = url.searchParams.get("role");
    const sessionId =
      String(url.searchParams.get("sessionId") || "").trim().slice(0, 64) ||
      crypto.randomUUID();

    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return jsonResponse({ ok: false, error: "expected-websocket" }, 426);
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const now = Date.now();

    let st = this._getState();
    let live = this._liveSockets();

    // Retire stale sockets before making room decisions.
    let retiredAny = false;
    for (const old of [...live.host, ...live.join]) {
      if (this._isStale(old, now)) {
        this._retire(old, 4001, "stale");
        retiredAny = true;
      }
    }
    if (retiredAny) live = this._liveSockets();

    // Expire abandoned states before accepting or rejecting.
    if (
      st.phase === "waiting" &&
      live.host.length === 0 &&
      st.host_disconnected_at &&
      now - st.host_disconnected_at > LOBBY_GRACE_MS
    ) {
      for (const g of live.join) this._retire(g, 4008, "host-timeout");
      st = this._resetRoom();
      live = { host: [], join: [] };
    } else if (
      st.phase === "playing" &&
      live.host.length === 0 &&
      live.join.length === 0 &&
      st.host_disconnected_at &&
      st.guest_disconnected_at &&
      now - st.host_disconnected_at > MATCH_GRACE_MS &&
      now - st.guest_disconnected_at > MATCH_GRACE_MS
    ) {
      st = this._resetRoom();
      live = { host: [], join: [] };
    } else if (
      st.phase === "ended" &&
      live.host.length === 0 &&
      live.join.length === 0 &&
      now - (st.updated_at || 0) > ENDED_TTL_MS
    ) {
      st = this._resetRoom();
      live = { host: [], join: [] };
    }

    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong")
    );

    if (role === "host") {
      const isReconnectingHost =
        Boolean(st.host_session) &&
        st.host_session === sessionId &&
        st.phase !== "empty";

      if (isReconnectingHost) {
        for (const old of live.host) this._retire(old, 4000, "replaced");
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({
          role: "host",
          sessionId,
          opened: now,
          reject: false,
          done: false,
          replaced: false,
        });
        st = this._saveState({ host_disconnected_at: null });
        const freshLive = this._liveSockets();

        if (st.phase === "waiting") {
          this._send(server, { t: "_ready", role: "host", code, resumed: true });
          if (freshLive.join.length > 0) {
            st = this._startMatch([server], freshLive.join);
          }
        } else if (st.phase === "playing") {
          this._send(server, {
            t: "_resumed",
            role: "host",
            code,
            seed: st.match_seed,
          });
          for (const g of freshLive.join) {
            this._send(g, { t: "_peer_reconnected", role: "host" });
          }
        } else if (st.phase === "ended") {
          this._send(server, {
            t: "_resumed",
            role: "host",
            code,
            phase: "ended",
          });
        }
      } else {
        const roomBusy =
          st.phase !== "empty" &&
          (live.host.length > 0 ||
            st.phase === "playing" ||
            (st.phase === "waiting" &&
              st.host_disconnected_at &&
              now - st.host_disconnected_at <= LOBBY_GRACE_MS));

        if (roomBusy) {
          return this._reject(
            server,
            client,
            "room-in-use",
            "房碼已被使用，正在重新產生",
            4009
          );
        }

        for (const old of [...live.host, ...live.join]) {
          this._retire(old, 4000, "reset");
        }
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({
          role: "host",
          sessionId,
          opened: now,
          reject: false,
          done: false,
          replaced: false,
        });
        st = this._saveState({
          code,
          phase: "waiting",
          host_session: sessionId,
          guest_session: null,
          match_seed: null,
          host_disconnected_at: null,
          guest_disconnected_at: null,
          rematch_host: 0,
          rematch_guest: 0,
        });
        this._send(server, { t: "_ready", role: "host", code });
      }
    } else if (role === "join") {
      const isReconnectingGuest =
        Boolean(st.guest_session) &&
        st.guest_session === sessionId &&
        (st.phase === "playing" ||
          st.phase === "ended" ||
          st.phase === "waiting");

      if (isReconnectingGuest) {
        for (const old of live.join) this._retire(old, 4000, "replaced");
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({
          role: "join",
          sessionId,
          opened: now,
          reject: false,
          done: false,
          replaced: false,
        });
        st = this._saveState({ guest_disconnected_at: null });
        const freshLive = this._liveSockets();

        if (st.phase === "playing") {
          this._send(server, {
            t: "_resumed",
            role: "join",
            code,
            seed: st.match_seed,
          });
          for (const h of freshLive.host) {
            this._send(h, { t: "_peer_reconnected", role: "join" });
          }
        } else if (st.phase === "waiting") {
          if (freshLive.host.length > 0) {
            st = this._startMatch(freshLive.host, [server]);
          } else {
            this._send(server, {
              t: "_waiting_host",
              code,
              graceMs: Math.max(
                0,
                LOBBY_GRACE_MS - (now - (st.host_disconnected_at || now))
              ),
            });
          }
        } else if (st.phase === "ended") {
          this._send(server, {
            t: "_resumed",
            role: "join",
            code,
            phase: "ended",
          });
        }
      } else {
        if (st.phase === "empty") {
          return this._reject(
            server,
            client,
            "room-not-found",
            "找不到此房間，請確認 4 位房碼",
            4004
          );
        }
        if (st.phase === "playing" || st.phase === "ended") {
          return this._reject(
            server,
            client,
            "room-full",
            "此房間已滿或已結束",
            4003
          );
        }
        if (live.join.length > 0) {
          return this._reject(
            server,
            client,
            "room-full",
            "此房間已滿",
            4003
          );
        }

        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({
          role: "join",
          sessionId,
          opened: now,
          reject: false,
          done: false,
          replaced: false,
        });
        st = this._saveState({
          guest_session: sessionId,
          guest_disconnected_at: null,
        });
        const freshLive = this._liveSockets();

        if (freshLive.host.length > 0) {
          this._send(server, { t: "_ready", role: "join", code });
          st = this._startMatch(freshLive.host, [server]);
        } else {
          this._send(server, {
            t: "_waiting_host",
            code,
            graceMs: Math.max(
              0,
              LOBBY_GRACE_MS - (now - (st.host_disconnected_at || now))
            ),
          });
        }
      }
    } else {
      return this._reject(server, client, "bad-role", "無效的角色參數", 4002);
    }

    await this._scheduleNextAlarm(this._getState());
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message === "ping") return;
    if (message.length > MAX_MESSAGE_BYTES) return;

    const att = this._getAttachment(ws);
    if (att.reject || att.done || att.replaced) return;

    let msg;
    try {
      msg = JSON.parse(message);
    } catch (_) {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    const type = msg.type || msg.t;
    if (typeof type !== "string") return;

    const live = this._liveSockets();
    const others = att.role === "host" ? live.join : live.host;
    let st = this._getState();

    if (type === "forfeit" || type === "defeated") {
      st = this._saveState({
        phase: "ended",
        rematch_host: 0,
        rematch_guest: 0,
      });
      const reason =
        typeof msg.reason === "string"
          ? msg.reason.slice(0, 64)
          : type === "forfeit"
          ? "對手已退出對戰"
          : "中央核心被毀";
      for (const o of others) this._send(o, { type, reason });
      await this._scheduleNextAlarm(st);
      return;
    }

    if (type === "leave" || type === "opponent_left") {
      att.done = true;
      try {
        ws.serializeAttachment(att);
      } catch (_) {}
      if (st.phase === "waiting" && att.role === "host") {
        for (const o of others) {
          this._send(o, {
            t: "_error",
            code: "host-left",
            message: "房主已取消房間",
          });
          this._retire(o, 4005, "host-left");
        }
        st = this._resetRoom();
        await this._scheduleNextAlarm(st);
      } else {
        if (st.phase === "playing") {
          st = this._saveState({
            phase: "ended",
            rematch_host: 0,
            rematch_guest: 0,
          });
        } else if (st.phase === "waiting" && att.role === "join") {
          st = this._saveState({
            guest_session: null,
            guest_disconnected_at: null,
          });
        }
        for (const o of others) this._send(o, { type: "opponent_left" });
        await this._scheduleNextAlarm(st);
      }
      try {
        ws.close(1000, "leave");
      } catch (_) {}
      return;
    }

    if (type === "rematch_request") {
      if (st.phase !== "ended") return;
      st = this._saveState(
        att.role === "host" ? { rematch_host: 1 } : { rematch_guest: 1 }
      );
      for (const o of others) this._send(o, { type: "rematch_request" });
      if (
        st.rematch_host === 1 &&
        st.rematch_guest === 1 &&
        live.host.length > 0 &&
        live.join.length > 0
      ) {
        st = this._startMatch(live.host, live.join, { rematch: true });
      }
      await this._scheduleNextAlarm(st);
      return;
    }

    if (type === "send_monster") {
      if (!ALLOWED_MONSTERS.has(msg.kind)) return;
      for (const o of others) {
        this._send(o, { type: "send_monster", kind: msg.kind });
      }
      return;
    }

    if (type === "state") {
      const sanitized = {
        type: "state",
        coreHp: clampFinite(msg.coreHp, 0, 0, 100000),
        maxCoreHp: clampFinite(msg.maxCoreHp, 100, 1, 100000),
        wave: Math.floor(clampFinite(msg.wave, 1, 1, 999)),
        soldiers: Math.floor(clampFinite(msg.soldiers, 0, 0, 500)),
        walls: Math.floor(clampFinite(msg.walls, 0, 0, 500)),
        kills: Math.floor(clampFinite(msg.kills, 0, 0, 100000)),
      };
      for (const o of others) this._send(o, sanitized);
      return;
    }

    // --- Drop Defence v3.0 M3 Co-op (Host-Authoritative) ---
    if (type === "coop_action") {
      if (typeof msg.action !== "string" || msg.action.length === 0 || msg.action.length > 48) {
        return;
      }
      const forwarded = {
        type: "coop_action",
        from: att.role,
        action: msg.action,
        seq: clampFinite(msg.seq, 0, 0, 1e9),
        payload: msg.payload && typeof msg.payload === "object" ? msg.payload : {},
      };
      for (const o of others) this._send(o, forwarded);
      return;
    }

    if (type === "coop_sync") {
      if (att.role !== "host") return;
      if (!msg.snap || typeof msg.snap !== "object") return;
      const forwarded = {
        type: "coop_sync",
        from: "host",
        full: Boolean(msg.full),
        snap: msg.snap,
        events: Array.isArray(msg.events) ? msg.events.slice(0, 64) : [],
      };
      for (const g of live.join) this._send(g, forwarded);
      return;
    }

    if (type === "coop_ghost") {
      const forwarded = {
        type: "coop_ghost",
        from: att.role,
        active: Boolean(msg.active),
        kind: msg.kind === "tower" ? "tower" : "block",
        shapeId: typeof msg.shapeId === "string" ? msg.shapeId.slice(0, 4) : "",
        rotation: Math.floor(clampFinite(msg.rotation, 0, 0, 3)),
        towerType: typeof msg.towerType === "string" ? msg.towerType.slice(0, 20) : "",
        col: Math.floor(clampFinite(msg.col, -1, -1, 64)),
        row: Math.floor(clampFinite(msg.row, -1, -1, 64)),
        ok: Boolean(msg.ok),
      };
      for (const o of others) this._send(o, forwarded);
      return;
    }

    if (type === "coop_ready") {
      const forwarded = {
        type: "coop_ready",
        from: att.role,
        ready: Boolean(msg.ready),
      };
      for (const o of others) this._send(o, forwarded);
      return;
    }

    if (type === "coop_match_end") {
      if (att.role !== "host") return;
      st = this._saveState({
        phase: "ended",
        rematch_host: 0,
        rematch_guest: 0,
      });
      const outcome = msg.outcome === "victory" ? "victory" : "defeat";
      for (const g of live.join) {
        this._send(g, { type: "coop_match_end", outcome });
      }
      await this._scheduleNextAlarm(st);
      return;
    }
  }

  async webSocketClose(ws) {
    await this._handleDisconnect(ws);
  }

  async webSocketError(ws) {
    await this._handleDisconnect(ws);
  }

  async alarm() {
    const now = Date.now();
    let st = this._getState();
    const live = this._liveSockets();

    if (st.phase === "playing") {
      if (
        live.host.length === 0 &&
        st.host_disconnected_at &&
        now - st.host_disconnected_at >= MATCH_GRACE_MS - 500
      ) {
        st = this._saveState({
          phase: "ended",
          rematch_host: 0,
          rematch_guest: 0,
        });
        for (const g of live.join) {
          this._send(g, {
            t: "_peer_disconnected",
            reason: "房主斷線超時",
          });
        }
      } else if (
        live.join.length === 0 &&
        st.guest_disconnected_at &&
        now - st.guest_disconnected_at >= MATCH_GRACE_MS - 500
      ) {
        st = this._saveState({
          phase: "ended",
          rematch_host: 0,
          rematch_guest: 0,
        });
        for (const h of live.host) {
          this._send(h, {
            t: "_peer_disconnected",
            reason: "對手斷線超時",
          });
        }
      }
    } else if (st.phase === "waiting") {
      if (
        live.host.length === 0 &&
        st.host_disconnected_at &&
        now - st.host_disconnected_at >= LOBBY_GRACE_MS - 500
      ) {
        for (const g of live.join) {
          this._send(g, {
            t: "_error",
            code: "host-timeout",
            message: "房主長時間未返回，房間已關閉",
          });
          this._retire(g, 4008, "host-timeout");
        }
        st = this._resetRoom();
      }
    } else if (st.phase === "ended") {
      if (
        live.host.length === 0 &&
        live.join.length === 0 &&
        now - (st.updated_at || 0) >= ENDED_TTL_MS - 500
      ) {
        st = this._resetRoom();
      }
    }

    await this._scheduleNextAlarm(st);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "drop-defence-relay",
        version: "2.0.0",
        protocols: ["pvp-v1", "coop-v3"],
      });
    }

    if (url.pathname === "/ws") {
      const code = normalizeCode(url.searchParams.get("code"));
      if (!/^[0-9]{4}$/.test(code)) {
        return jsonResponse(
          { ok: false, error: "bad-code", message: "Room code must be 4 digits." },
          400
        );
      }
      const role = url.searchParams.get("role");
      if (role !== "host" && role !== "join") {
        return jsonResponse(
          { ok: false, error: "bad-role", message: "Role must be host or join." },
          400
        );
      }
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return jsonResponse(
          { ok: false, error: "expected-websocket" },
          426
        );
      }
      const stub = env.ROOMS.getByName("room-" + code);
      return stub.fetch(request);
    }

    return jsonResponse({ ok: false, error: "not-found" }, 404);
  },
};
