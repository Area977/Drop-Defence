// Drop Defence v3.0 — Outdoor Storybook responsive HUD (M3 Online Co-op + M2 Tabbed Trays)
import {
  MAX_TOWER_LEVEL,
  RUNES,
  TARGETING_LABELS,
  TETROMINOES,
  TOWER_KEYS,
  TOWERS,
  rotateOffsets,
} from '../core/constants.js';
import {
  computeTowerStats,
  getActiveBoss,
  getNextWaveSummary,
  getWaveEnemyCounts,
} from '../core/sim.js';

function makeMiniShapeSvg(shapeId, rotation = 0) {
  const def = TETROMINOES[shapeId];
  if (!def) return '';
  const pts = rotateOffsets(def.cells, rotation);
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of pts) {
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const maxDim = Math.max(maxX + 1, maxY + 1);
  const sz = maxDim >= 4 ? 8.5 : 10.5;
  const pad = 2;
  const w = (maxX + 1) * sz + pad * 2;
  const h = (maxY + 1) * sz + pad * 2;
  const rects = pts
    .map(
      ([x, y]) =>
        `<rect x="${pad + x * sz}" y="${pad + y * sz}" width="${sz - 1.4}" height="${sz - 1.4}" rx="1.6" fill="${def.color}" stroke="${def.baseColor || '#151c2e'}" stroke-width="1.15"/>`
    )
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${Math.min(44, w)}" height="${Math.min(38, h)}" aria-hidden="true">${rects}</svg>`;
}

function makeTowerIconSvg(towerKey) {
  switch (towerKey) {
    case 'arrow':
      return `<svg viewBox="0 0 48 40" width="42" height="36" aria-hidden="true">
        <ellipse cx="24" cy="34" rx="14" ry="4" fill="rgba(0,0,0,0.28)"/>
        <polygon points="14,33 17,19 31,19 34,33" fill="#e6dcc8" stroke="#6b5d47" stroke-width="1.6"/>
        <rect x="13" y="16" width="22" height="5" rx="2" fill="#2e70db" stroke="#183f85" stroke-width="1.4"/>
        <rect x="19" y="11" width="10" height="7" rx="1.5" fill="#f0b932" stroke="#8a600a" stroke-width="1.2"/>
        <path d="M11 12 Q24 2 37 12" fill="none" stroke="#9c6838" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="24" y1="15" x2="24" y2="3" stroke="#45e2ff" stroke-width="2.6" stroke-linecap="round"/>
        <polygon points="24,1 20,7 28,7" fill="#7beeff"/>
      </svg>`;
    case 'frost':
      return `<svg viewBox="0 0 48 40" width="42" height="36" aria-hidden="true">
        <ellipse cx="24" cy="34" rx="14" ry="4" fill="rgba(0,0,0,0.28)"/>
        <polygon points="14,33 18,22 30,22 34,33" fill="#d6ecfa" stroke="#4ba8db" stroke-width="1.6"/>
        <polygon points="24,3 33,19 24,27 15,19" fill="#6ce5ff" stroke="#197eb3" stroke-width="1.5"/>
        <polygon points="24,3 29,19 24,27" fill="#b8f4ff" opacity="0.65"/>
        <circle cx="11" cy="14" r="3" fill="#c4f6ff"/>
        <circle cx="37" cy="16" r="2.6" fill="#c4f6ff"/>
      </svg>`;
    case 'flame':
      return `<svg viewBox="0 0 48 40" width="42" height="36" aria-hidden="true">
        <ellipse cx="24" cy="34" rx="14" ry="4" fill="rgba(0,0,0,0.28)"/>
        <rect x="14" y="23" width="20" height="10" rx="2" fill="#7a4236" stroke="#3a201b" stroke-width="1.5"/>
        <polygon points="12,18 36,18 32,25 16,25" fill="#c98828" stroke="#6e4409" stroke-width="1.4"/>
        <path d="M24 3 C31 10 34 14 31 20 C29 22 19 22 17 20 C14 14 18 11 21 8 C22 10 23 10 24 3 Z" fill="#ff6b24" stroke="#b32c09" stroke-width="1.2"/>
        <path d="M24 10 C27 13 28 16 26 19 C25 20 23 20 22 19 C20 16 21 13 24 10 Z" fill="#ffe066"/>
      </svg>`;
    case 'arcane':
      return `<svg viewBox="0 0 48 40" width="42" height="36" aria-hidden="true">
        <ellipse cx="24" cy="34" rx="14" ry="4" fill="rgba(0,0,0,0.28)"/>
        <polygon points="16,33 19,17 29,17 32,33" fill="#4c3f6e" stroke="#251d3a" stroke-width="1.5"/>
        <rect x="15" y="23" width="18" height="4" rx="1" fill="#f0c246" stroke="#85610e" stroke-width="1.1"/>
        <ellipse cx="24" cy="11" rx="11" ry="4" fill="none" stroke="#62ecff" stroke-width="2" transform="rotate(-14 24 11)"/>
        <polygon points="24,2 30,11 24,19 18,11" fill="#c482ff" stroke="#5d23a3" stroke-width="1.4"/>
        <polygon points="24,2 27,11 24,19" fill="#eed6ff" opacity="0.6"/>
      </svg>`;
    case 'mortar':
      return `<svg viewBox="0 0 48 40" width="42" height="36" aria-hidden="true">
        <ellipse cx="24" cy="34" rx="18" ry="4.5" fill="rgba(0,0,0,0.3)"/>
        <rect x="8" y="23" width="32" height="10" rx="2.5" fill="#d9ccb2" stroke="#6b5e46" stroke-width="1.6"/>
        <rect x="11" y="19" width="26" height="5" rx="1.5" fill="#565c6b" stroke="#292d38" stroke-width="1.3"/>
        <g transform="rotate(-38 22 17)">
          <rect x="14" y="9" width="22" height="12" rx="3" fill="#3a3e4a" stroke="#1f222b" stroke-width="1.4"/>
          <rect x="32" y="7.5" width="4.5" height="15" rx="1.8" fill="#f0b932" stroke="#855e08" stroke-width="1.2"/>
        </g>
        <circle cx="15" cy="18" r="3.4" fill="#232630"/>
        <circle cx="19" cy="19.5" r="2.8" fill="#232630"/>
      </svg>`;
    default:
      return '';
  }
}

export class HudController {
  constructor(root, state, actions) {
    this.root = root;
    this.state = state;
    this.actions = actions;
    this.toastTimer = null;
    this.lastTimerSec = null;
    this.lastTrayKey = '';
    this.lastInspectorKey = '';
    this.lastRewardKey = '';
    this.lastPreviewKey = '';
    this.openTab = null; // null | 'block' | 'tower'
    this.netMeta = {
      online: false,
      role: null, // 'host' | 'join' | null
      rttMs: null,
      peerDisconnected: false,
      rematchRequested: false,
    };
    this.lobbyTab = 'host';
    this.renderShell();
  }

  setNetMeta(patch = {}) {
    this.netMeta = { ...this.netMeta, ...patch };
    this.sync(null);
  }

  setOpenTab(tab) {
    this.openTab = tab === 'block' || tab === 'tower' ? tab : null;
    this.lastTrayKey = '';
    this.sync(null);
  }

  toggleTab(tab) {
    if (tab !== 'block' && tab !== 'tower') return;
    this.openTab = this.openTab === tab ? null : tab;
    this.lastTrayKey = '';
    this.sync(null);
  }

  renderShell() {
    this.root.innerHTML = `
      <div class="hud-top-stack">
      <header class="hud-top">
        <div class="hud-group">
          <div class="badge badge-hp" title="城堡生命">🏰 <span id="hud-hp"></span></div>
          <div class="badge badge-gold" title="我的金幣">🪙 <span id="hud-gold"></span></div>
          <div class="badge" title="波次">⚔️ <span id="hud-wave"></span></div>
          <div class="badge badge-monsters" id="hud-monsters-badge" title="剩餘怪物 / 本波怪物總數">👾 <span id="hud-monsters"></span></div>
          <div class="badge badge-path" id="hud-path-badge" title="怪物總路徑長度">🧭 <span id="hud-path"></span></div>
          <div class="badge badge-timer" id="hud-timer-badge" title="備戰剩餘時間">⏱ <span id="hud-timer"></span></div>
          <div class="badge badge-runes hidden" id="hud-runes-badge" title="背包中未鑲嵌符文">💎 <span id="hud-runes">0</span></div>
          <div class="badge badge-coop-turn hidden" id="hud-coop-turn"></div>
          <div class="badge badge-coop-peer hidden" id="hud-coop-peer"></div>
        </div>
        <div class="hud-group">
          <button class="hud-btn view-toggle-btn" id="btn-view-mode" title="切換 2.5D / 北上俯瞰 (V)">🎥 2.5D</button>
          <div class="elev-pill" id="elev-pill" title="調整仰角 (45°–55°)">
            <label for="slider-elev">📐 <span id="hud-elev">55°</span></label>
            <input id="slider-elev" type="range" min="45" max="55" step="1" value="55" />
          </div>
          <button class="hud-btn" id="btn-cam-l" title="鏡頭左轉 (Q)">⟲ Q</button>
          <button class="hud-btn compass-btn" id="btn-compass" title="點擊回正北方">
            <svg id="compass-arrow" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <polygon points="12,2 16,12 12,10 8,12" fill="#ff6b6b"/>
              <polygon points="12,22 16,12 12,14 8,12" fill="#cbd5e1"/>
            </svg>
            <span>N</span>
          </button>
          <button class="hud-btn" id="btn-cam-r" title="鏡頭右轉 (E)">E ⟳</button>
          <button class="hud-btn" id="btn-speed" title="切換倍速">1×</button>
          <button class="hud-btn" id="btn-mute" title="靜音切換">🔊</button>
        </div>
      </header>

      <div class="hud-subbar">
        <div class="coop-disconnect-banner hidden" id="coop-disconnect-banner">⚠️ 隊友暫時斷線，等待重連中…</div>
        <div class="wave-preview-pill hidden" id="wave-preview-pill"></div>
        <div class="boss-bar-wrap hidden" id="boss-bar-wrap">
          <div class="boss-bar-head">
            <span id="boss-bar-name"></span>
            <span id="boss-bar-hp"></span>
          </div>
          <div class="boss-bar-track"><div class="boss-bar-fill" id="boss-bar-fill" style="width:100%"></div></div>
        </div>
      </div>
      </div>

      <aside class="inspector-panel hidden" id="inspector-panel"></aside>

      <div class="hud-hint">拖曳旋轉 / 調仰角 · 點選石牆或防禦塔分頁後拖曳放置 · R 旋轉 · V 俯瞰 · Space 下一波</div>
      <div id="hud-toast" class="hud-toast" aria-live="polite"></div>

      <div id="drag-cancel-zone" class="drag-cancel-zone" aria-hidden="true">✕ 拖曳至此取消放置</div>
      <div id="drag-float-pill" class="drag-float-pill hidden" aria-hidden="true"></div>

      <div id="hud-reward-overlay" class="hud-overlay hidden">
        <div class="reward-card-wrap">
          <h2 id="reward-title"></h2>
          <p class="reward-sub" id="reward-sub">選擇 1 項戰術獎勵（備戰倒數已暫停，可按 1 / 2 / 3）</p>
          <div class="reward-grid" id="reward-grid"></div>
          <div class="reward-waiting-note hidden" id="reward-waiting">✅ 已選擇戰術獎勵，等待隊友選擇…</div>
        </div>
      </div>

      <div id="hud-overlay" class="hud-overlay hidden">
        <div class="overlay-card">
          <h2 id="overlay-title"></h2>
          <p id="overlay-sub"></p>
          <div class="overlay-actions">
            <button class="cta-btn" id="btn-restart">再戰一局</button>
            <button class="hud-btn" id="btn-return-title">🏠 返回主選單</button>
          </div>
        </div>
      </div>

      <div id="start-screen" class="title-overlay">
        <div class="title-card">
          <span class="title-badge">v3.0 M3</span>
          <h1>Drop Defence</h1>
          <p class="title-sub">2.5D 室外童話風迷宮築城 × Roguelite 塔防</p>
          <div class="title-menu">
            <button class="menu-btn primary" id="btn-start-solo">⚔️ 單人遊戲</button>
            <button class="menu-btn secondary" id="btn-start-coop">🤝 合作</button>
            <button class="menu-btn danger" id="btn-start-exit">🚪 離開遊戲</button>
          </div>
        </div>
      </div>

      <div id="coop-lobby-modal" class="title-overlay hidden">
        <div class="title-card lobby-card">
          <span class="title-badge">雙人連線合作 · 桌面 / 手機跨裝置</span>
          <h1 style="font-size:24px;margin-bottom:14px;">合作房間</h1>
          <div class="lobby-tabs">
            <button type="button" class="lobby-tab active" id="lobby-tab-host">🏠 建立房間</button>
            <button type="button" class="lobby-tab" id="lobby-tab-join">🚪 加入房間</button>
          </div>

          <div class="lobby-panel" id="lobby-panel-host">
            <div class="room-code-box">
              <div class="room-code-label">分享此 4 位房碼給隊友</div>
              <div class="room-code-val" id="lobby-host-code">----</div>
            </div>
            <div class="lobby-copy-row">
              <button type="button" class="hud-btn" id="btn-copy-code">📋 複製房碼</button>
              <button type="button" class="hud-btn" id="btn-copy-invite">🔗 複製邀請連結</button>
            </div>
            <button type="button" class="menu-btn primary" id="btn-create-room">建立 / 重新開房</button>
          </div>

          <div class="lobby-panel hidden" id="lobby-panel-join">
            <input
              id="input-room-code"
              class="room-code-input"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="4"
              placeholder="0000"
              aria-label="輸入 4 位數字房碼"
            />
            <button type="button" class="menu-btn primary" id="btn-join-room">🚪 加入房間</button>
          </div>

          <div class="lobby-status" id="lobby-status">點擊建立房間，或輸入隊友房碼加入。</div>

          <div class="lobby-footer-links">
            <button type="button" class="lobby-link-btn" id="btn-coop-offline">單機試玩合作地圖（16×18 · 60s）</button>
            <button type="button" class="lobby-link-btn" id="btn-lobby-back">← 返回主選單</button>
          </div>
        </div>
      </div>

      <div id="exit-confirm-modal" class="hud-overlay exit-confirm-overlay hidden">
        <div class="overlay-card">
          <h2>離開遊戲</h2>
          <p>確定要關閉並離開遊戲嗎？</p>
          <div class="overlay-actions">
            <button class="cta-btn exit-btn-yes" id="btn-exit-yes">是</button>
            <button class="hud-btn exit-btn-no" id="btn-exit-no">否</button>
          </div>
        </div>
      </div>

      <div id="closed-screen" class="title-overlay hidden">
        <div class="title-card">
          <h1>遊戲已關閉</h1>
          <p class="title-sub">您可以安全關閉此瀏覽器分頁。</p>
          <button class="menu-btn primary" id="btn-reopen-game">重新開啟遊戲</button>
        </div>
      </div>

      <footer class="hud-bottom">
        <div class="tray-popover tray-hidden" id="tray-popover">
          <div class="tray-head">
            <span class="tray-title" id="tray-title"></span>
            <div class="tray-head-actions">
              <button class="tray-mini-btn hidden" id="tray-rotate" title="旋轉方塊 (R)">↻ 旋轉 (R)</button>
              <button class="tray-mini-btn" id="tray-close" title="收合欄位 (Esc)">✕</button>
            </div>
          </div>
          <div class="tray-cards" id="tray-cards"></div>
        </div>
        <div class="dock-panel" id="dock-panel">
          <div class="tool-toggle">
            <button class="tool-btn" id="tab-block">🧱 石牆 <small id="block-rem">3/3</small></button>
            <button class="tool-btn" id="tab-tower">🏰 防禦塔</button>
          </div>
          <div class="dock-actions">
            <button class="cta-btn" id="btn-wave">下一波 (Space)</button>
          </div>
        </div>
      </footer>
    `;

    this.$hp = this.root.querySelector('#hud-hp');
    this.$gold = this.root.querySelector('#hud-gold');
    this.$wave = this.root.querySelector('#hud-wave');
    this.$monsters = this.root.querySelector('#hud-monsters');
    this.$path = this.root.querySelector('#hud-path');
    this.$pathBadge = this.root.querySelector('#hud-path-badge');
    this.$timerBadge = this.root.querySelector('#hud-timer-badge');
    this.$timer = this.root.querySelector('#hud-timer');
    this.$runesBadge = this.root.querySelector('#hud-runes-badge');
    this.$runes = this.root.querySelector('#hud-runes');
    this.$coopTurn = this.root.querySelector('#hud-coop-turn');
    this.$coopPeer = this.root.querySelector('#hud-coop-peer');
    this.$coopDisconnect = this.root.querySelector('#coop-disconnect-banner');

    this.$previewPill = this.root.querySelector('#wave-preview-pill');
    this.$bossWrap = this.root.querySelector('#boss-bar-wrap');
    this.$bossName = this.root.querySelector('#boss-bar-name');
    this.$bossHp = this.root.querySelector('#boss-bar-hp');
    this.$bossFill = this.root.querySelector('#boss-bar-fill');
    this.$inspector = this.root.querySelector('#inspector-panel');
    this.$rewardOverlay = this.root.querySelector('#hud-reward-overlay');
    this.$rewardTitle = this.root.querySelector('#reward-title');
    this.$rewardSub = this.root.querySelector('#reward-sub');
    this.$rewardGrid = this.root.querySelector('#reward-grid');
    this.$rewardWaiting = this.root.querySelector('#reward-waiting');

    this.$viewBtn = this.root.querySelector('#btn-view-mode');
    this.$elevPill = this.root.querySelector('#elev-pill');
    this.$elevVal = this.root.querySelector('#hud-elev');
    this.$elevSlider = this.root.querySelector('#slider-elev');
    this.$camL = this.root.querySelector('#btn-cam-l');
    this.$camR = this.root.querySelector('#btn-cam-r');
    this.$compass = this.root.querySelector('#btn-compass');
    this.$compassArrow = this.root.querySelector('#compass-arrow');
    this.$speed = this.root.querySelector('#btn-speed');
    this.$mute = this.root.querySelector('#btn-mute');

    this.$trayPopover = this.root.querySelector('#tray-popover');
    this.$trayTitle = this.root.querySelector('#tray-title');
    this.$trayRotate = this.root.querySelector('#tray-rotate');
    this.$trayClose = this.root.querySelector('#tray-close');
    this.$trayCards = this.root.querySelector('#tray-cards');
    this.$dockPanel = this.root.querySelector('#dock-panel');
    this.$tabBlock = this.root.querySelector('#tab-block');
    this.$blockRem = this.root.querySelector('#block-rem');
    this.$tabTower = this.root.querySelector('#tab-tower');
    this.$btnWave = this.root.querySelector('#btn-wave');
    this.$dragCancelZone = this.root.querySelector('#drag-cancel-zone');
    this.$dragFloatPill = this.root.querySelector('#drag-float-pill');

    this.$toast = this.root.querySelector('#hud-toast');
    this.$overlay = this.root.querySelector('#hud-overlay');
    this.$overlayTitle = this.root.querySelector('#overlay-title');
    this.$overlaySub = this.root.querySelector('#overlay-sub');
    this.$btnRestart = this.root.querySelector('#btn-restart');
    this.$startScreen = this.root.querySelector('#start-screen');
    this.$coopLobby = this.root.querySelector('#coop-lobby-modal');
    this.$lobbyTabHost = this.root.querySelector('#lobby-tab-host');
    this.$lobbyTabJoin = this.root.querySelector('#lobby-tab-join');
    this.$lobbyPanelHost = this.root.querySelector('#lobby-panel-host');
    this.$lobbyPanelJoin = this.root.querySelector('#lobby-panel-join');
    this.$lobbyHostCode = this.root.querySelector('#lobby-host-code');
    this.$inputRoomCode = this.root.querySelector('#input-room-code');
    this.$lobbyStatus = this.root.querySelector('#lobby-status');
    this.$exitModal = this.root.querySelector('#exit-confirm-modal');
    this.$closedScreen = this.root.querySelector('#closed-screen');

    this.$viewBtn.addEventListener('click', () => this.actions.toggleViewMode());
    this.$elevSlider.addEventListener('input', (e) => this.actions.setElevationDeg(Number(e.target.value)));
    this.$camL.addEventListener('click', () => this.actions.nudgeCamera(-Math.PI / 4));
    this.$camR.addEventListener('click', () => this.actions.nudgeCamera(Math.PI / 4));
    this.$compass.addEventListener('click', () => this.actions.resetNorth());
    this.$speed.addEventListener('click', () => this.actions.toggleSpeed());
    this.$mute.addEventListener('click', () => this.actions.toggleMute());

    this.$tabBlock.addEventListener('click', () => this.toggleTab('block'));
    this.$tabTower.addEventListener('click', () => this.toggleTab('tower'));
    this.$trayRotate.addEventListener('click', () => this.actions.rotateBlock());
    this.$trayClose.addEventListener('click', () => this.setOpenTab(null));
    this.$btnWave.addEventListener('click', () => this.actions.startWave());
    this.$btnRestart.addEventListener('click', () => this.actions.restart());
    this.root.querySelector('#btn-return-title').addEventListener('click', () => this.actions.returnToTitle());
    this.root.querySelector('#btn-start-solo').addEventListener('click', () => this.actions.startGame('solo'));
    this.root.querySelector('#btn-start-coop').addEventListener('click', () => this.actions.openCoopLobby());
    this.root.querySelector('#btn-start-exit').addEventListener('click', () => this.actions.requestExit());
    this.root.querySelector('#btn-exit-yes').addEventListener('click', () => this.actions.confirmExit());
    this.root.querySelector('#btn-exit-no').addEventListener('click', () => this.actions.cancelExit());
    this.root.querySelector('#btn-reopen-game').addEventListener('click', () => this.actions.reopenGame());

    this.$lobbyTabHost.addEventListener('click', () => this.setLobbyTab('host'));
    this.$lobbyTabJoin.addEventListener('click', () => this.setLobbyTab('join'));
    this.root.querySelector('#btn-create-room').addEventListener('click', () => this.actions.createCoopRoom());
    this.root.querySelector('#btn-join-room').addEventListener('click', () =>
      this.actions.joinCoopRoom(this.$inputRoomCode.value)
    );
    this.root.querySelector('#btn-copy-code').addEventListener('click', () => this.actions.copyRoomCode());
    this.root.querySelector('#btn-copy-invite').addEventListener('click', () => this.actions.copyInviteLink());
    this.root.querySelector('#btn-coop-offline').addEventListener('click', () => this.actions.startGame('coop'));
    this.root.querySelector('#btn-lobby-back').addEventListener('click', () => this.actions.closeCoopLobby());
    this.$inputRoomCode.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.actions.joinCoopRoom(this.$inputRoomCode.value);
      }
    });

    this.sync();
  }

  setLobbyTab(tab) {
    this.lobbyTab = tab === 'join' ? 'join' : 'host';
    const isHost = this.lobbyTab === 'host';
    this.$lobbyTabHost.classList.toggle('active', isHost);
    this.$lobbyTabJoin.classList.toggle('active', !isHost);
    this.$lobbyPanelHost.classList.toggle('hidden', !isHost);
    this.$lobbyPanelJoin.classList.toggle('hidden', isHost);
  }

  setLobbyState({ code = null, status = null, isError = false, inputValue = null } = {}) {
    if (code !== null) {
      this.$lobbyHostCode.textContent = code || '----';
    }
    if (inputValue !== null) {
      this.$inputRoomCode.value = inputValue;
    }
    if (status !== null) {
      this.$lobbyStatus.textContent = status;
      this.$lobbyStatus.classList.toggle('err', !!isError);
    }
  }

  setScreen(screen) {
    const isPlaying = screen === 'playing';
    this.root.classList.toggle('hud-screen-hidden', !isPlaying);
    this.$startScreen.classList.toggle('hidden', screen !== 'title');
    this.$coopLobby.classList.toggle('hidden', screen !== 'coop-lobby');
    this.$closedScreen.classList.toggle('hidden', screen !== 'closed');
    if (screen !== 'title') {
      this.$exitModal.classList.add('hidden');
    }
  }

  setExitConfirmVisible(visible) {
    this.$exitModal.classList.toggle('hidden', !visible);
  }

  getCancelZoneRect() {
    return this.$dragCancelZone.getBoundingClientRect();
  }

  setDraggingUI(active, overCancel = false, label = '', clientX = 0, clientY = 0) {
    this.$trayPopover.classList.toggle('drag-dim', active);
    this.$dockPanel.classList.toggle('drag-dim', active);
    this.$dragCancelZone.classList.toggle('active', active);
    this.$dragCancelZone.classList.toggle('over', active && overCancel);
    this.$dragCancelZone.textContent = overCancel ? '✕ 放手取消放置' : '✕ 拖曳至此取消放置';

    if (active && label && (clientX > 0 || clientY > 0)) {
      this.$dragFloatPill.classList.remove('hidden');
      this.$dragFloatPill.classList.toggle('cancel', overCancel);
      this.$dragFloatPill.textContent = overCancel ? `取消放置 ${label}` : `拖曳放置：${label}`;
      this.$dragFloatPill.style.left = `${clientX}px`;
      this.$dragFloatPill.style.top = `${clientY}px`;
    } else {
      this.$dragFloatPill.classList.add('hidden');
    }
  }

  updateCameraUI(camState) {
    if (!camState) return;
    const isTop = camState.mode === 'topdown';
    this.$viewBtn.textContent = isTop ? '🗺️ 俯瞰' : '🎥 2.5D';
    this.$viewBtn.classList.toggle('active', isTop);
    this.$camL.disabled = isTop;
    this.$camR.disabled = isTop;
    this.$compass.disabled = isTop;
    this.$elevSlider.disabled = isTop;
    this.$elevPill.classList.toggle('disabled', isTop);

    if (!isTop && Number.isFinite(camState.elevDeg)) {
      this.$elevVal.textContent = `${camState.elevDeg}°`;
      if (camState.resetting && document.activeElement === this.$elevSlider) {
        this.$elevSlider.blur();
      }
      if (camState.resetting || document.activeElement !== this.$elevSlider) {
        this.$elevSlider.value = String(camState.elevDeg);
      }
    } else if (isTop) {
      this.$elevVal.textContent = '90°';
    }

    const deg = -(camState.yaw * 180) / Math.PI;
    this.$compassArrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }

  syncTimerOnly() {
    const s = this.state;
    if (s.phase === 'prep') {
      const sec = Math.ceil(s.prepTimeRemaining);
      if (sec !== this.lastTimerSec) {
        this.lastTimerSec = sec;
        this.$timer.textContent = `${sec}s`;
        this.$timerBadge.classList.toggle('timer-warn', sec <= 30 && sec > 15);
        this.$timerBadge.classList.toggle('timer-urgent', sec <= 15);
        this.$timerBadge.classList.remove('timer-combat');
      }
    } else if (s.phase === 'reward') {
      if (this.lastTimerSec !== -3) {
        this.lastTimerSec = -3;
        this.$timer.textContent = '選獎勵';
        this.$timerBadge.classList.remove('timer-warn', 'timer-urgent', 'timer-combat');
      }
    } else if (s.phase === 'combat') {
      if (this.lastTimerSec !== -1) {
        this.lastTimerSec = -1;
        this.$timer.textContent = '戰鬥中';
        this.$timerBadge.classList.remove('timer-warn', 'timer-urgent');
        this.$timerBadge.classList.add('timer-combat');
      }
    } else {
      if (this.lastTimerSec !== -2) {
        this.lastTimerSec = -2;
        this.$timer.textContent = s.phase === 'victory' ? '已通關' : '結束';
        this.$timerBadge.classList.remove('timer-warn', 'timer-urgent', 'timer-combat');
      }
    }
  }

  syncTray() {
    const s = this.state;
    const isOnlineCoop = this.netMeta.online && s.mode === 'coop';
    const localIdx = s.localPlayerIndex || 0;
    const myBlockTurn = !isOnlineCoop || s.coopBlockTurnIndex === localIdx;

    this.$tabBlock.classList.toggle('active', this.openTab === 'block');
    this.$tabBlock.classList.toggle('depleted', s.phase !== 'prep' || s.hand.length === 0 || !myBlockTurn);
    this.$tabTower.classList.toggle('active', this.openTab === 'tower');
    this.$tabTower.classList.toggle('depleted', s.phase !== 'prep');

    if (!this.openTab) {
      this.$trayPopover.classList.add('tray-hidden');
      this.lastTrayKey = '';
      return;
    }

    this.$trayPopover.classList.remove('tray-hidden');
    const trayKey =
      this.openTab === 'tower'
        ? `tower|${s.gold}|${s.phase}`
        : `block|${s.phase}|${s.rotation}|${myBlockTurn}|${s.hand.map((c) => c.uid).join(',')}`;
    if (trayKey === this.lastTrayKey) return;
    this.lastTrayKey = trayKey;

    if (this.openTab === 'block') {
      this.$trayTitle.textContent = `🧱 石牆分頁（拖曳至空地放置 · 餘 ${s.hand.length}/${s.blocksPerRound}）`;
      this.$trayRotate.classList.toggle('hidden', s.phase !== 'prep' || s.hand.length === 0 || !myBlockTurn);

      if (s.phase === 'combat') {
        this.$trayCards.innerHTML = `<div class="hand-status">戰鬥中 — 守完本波重抽 3 件</div>`;
      } else if (s.phase === 'reward') {
        this.$trayCards.innerHTML = `<div class="hand-status">請先選擇波次獎勵</div>`;
      } else if (s.hand.length === 0) {
        this.$trayCards.innerHTML = `<div class="hand-status done">本回合方塊已用完</div>`;
      } else if (!myBlockTurn) {
        this.$trayCards.innerHTML = `<div class="hand-status">輪到隊友放置石牆 — 你可以先建造或升級防禦塔！</div>`;
      } else {
        this.$trayCards.innerHTML = s.hand
          .map((card, idx) => {
            const def = TETROMINOES[card.shapeId];
            const label = def?.label || card.shapeId;
            return `
              <button type="button" class="tray-card" data-drag-block="${idx}" title="拖曳 ${label} 至空地放置（拖曳時按 R 可旋轉）">
                <span class="tc-icon">${makeMiniShapeSvg(card.shapeId, s.rotation)}</span>
                <span class="tc-name">${label}</span>
              </button>`;
          })
          .join('');
        this.$trayCards.querySelectorAll('[data-drag-block]').forEach((btn) => {
          btn.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            const idx = Number(btn.dataset.dragBlock);
            const card = s.hand[idx];
            if (!card) return;
            const label = TETROMINOES[card.shapeId]?.label || card.shapeId;
            e.preventDefault();
            this.actions.startCardDrag(e, { kind: 'block', handIndex: idx, shapeId: card.shapeId, label });
          });
        });
      }
    } else {
      this.$trayRotate.classList.add('hidden');
      if (s.phase === 'combat') {
        this.$trayTitle.textContent = '🏰 防禦塔分頁（守城中不可新建）';
        this.$trayCards.innerHTML = `<div class="hand-status">守城中 — 僅可點擊場上防禦塔升級，守完本波後可再建造</div>`;
        return;
      }
      if (s.phase === 'reward') {
        this.$trayTitle.textContent = '🏰 防禦塔分頁';
        this.$trayCards.innerHTML = `<div class="hand-status">請先選擇波次獎勵</div>`;
        return;
      }
      this.$trayTitle.textContent = '🏰 防禦塔分頁（拖曳至石牆放手建造）';
      this.$trayCards.innerHTML = TOWER_KEYS.map((key) => {
        const def = TOWERS[key];
        const affordable = s.gold >= def.cost;
        return `
          <button type="button" class="tray-card ${affordable ? '' : 'unaffordable'}" data-drag-tower="${key}" title="拖曳 ${def.name} 至石牆建造（${def.desc}）">
            ${def.footprint > 1 ? `<span class="tc-size">${def.footprint}×${def.footprint}</span>` : ''}
            <span class="tc-icon">${makeTowerIconSvg(key)}</span>
            <span class="tc-name">${def.name}</span>
            <span class="tc-cost">${def.cost}g</span>
          </button>`;
      }).join('');
      this.$trayCards.querySelectorAll('[data-drag-tower]').forEach((btn) => {
        btn.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          const key = btn.dataset.dragTower;
          const def = TOWERS[key];
          if (!def) return;
          e.preventDefault();
          this.actions.startCardDrag(e, { kind: 'tower', towerType: key, label: def.name });
        });
      });
    }
  }

  syncInspector() {
    const s = this.state;
    const tower =
      s.selectedTowerId != null ? s.towers.find((t) => t.id === s.selectedTowerId) : null;
    if (!tower) {
      if (this.lastInspectorKey !== '') {
        this.lastInspectorKey = '';
        this.$inspector.classList.add('hidden');
      }
      return;
    }

    const def = TOWERS[tower.type];
    const stats = computeTowerStats(s, tower);
    const localIdx = s.localPlayerIndex || 0;
    const ownerIdx = tower.ownerIndex ?? 0;
    const isMine = s.mode !== 'coop' || !this.netMeta.online || ownerIdx === localIdx;
    const invKey = s.runeInventory.map((r) => `${r.uid}:${r.runeId}`).join(',');
    const inspKey = `${tower.id}|${tower.level}|${tower.targeting}|${tower.rune?.uid || 0}|${s.gold}|${invKey}|${isMine}`;
    if (inspKey === this.lastInspectorKey) return;
    this.lastInspectorKey = inspKey;

    const extras = [];
    if (stats.splashRadius > 0) extras.push(`濺射 ${stats.splashRadius.toFixed(2)}`);
    if (stats.slowFactor > 0) extras.push(`緩速 ${Math.round(stats.slowFactor * 100)}%`);
    if (stats.burnDps > 0) extras.push(`灼燒 ${stats.burnDps}/s`);
    if (stats.armorPierce > 0) extras.push(`破甲 ${Math.round(stats.armorPierce * 100)}%`);
    if (stats.chainCount > 0) extras.push(`連鎖 +${stats.chainCount}`);

    const curRuneDef = tower.rune ? RUNES[tower.rune.runeId] : null;
    const ownerTag =
      s.mode === 'coop'
        ? `<div class="insp-owner-tag p${ownerIdx}">${ownerIdx === 0 ? '🔵 P1 房主' : '🩷 P2 隊友'}</div>`
        : '';

    if (!isMine) {
      this.$inspector.innerHTML = `
        <div class="insp-head">
          <div class="insp-title">${def.icon} ${def.name} · Lv.${tower.level}/${MAX_TOWER_LEVEL}</div>
          <button class="insp-close" id="insp-close" title="關閉 (Esc)">✕</button>
        </div>
        ${ownerTag}
        <div class="insp-stats">
          傷害 <b>${stats.damage}</b> · 攻速 <b>${stats.fireRate}/s</b> · 射程 <b>${stats.range}</b>
          ${extras.length ? `<br/>${extras.join(' · ')}` : ''}
          ${curRuneDef ? `<br/>已鑲嵌：${curRuneDef.icon} ${curRuneDef.name}` : ''}
        </div>
        <div class="insp-readonly">隊友建造的防禦塔（僅供檢視）</div>
      `;
      this.$inspector.classList.remove('hidden');
      this.$inspector.querySelector('#insp-close').addEventListener('click', () => this.actions.closeInspector());
      return;
    }

    const canUpgrade = tower.level < MAX_TOWER_LEVEL && s.gold >= stats.upgradeCost;
    const upgradeLabel =
      tower.level >= MAX_TOWER_LEVEL
        ? '✅ 已達最高等級 (Lv.3)'
        : `⬆️ 升級 Lv.${tower.level + 1} (${stats.upgradeCost}g)`;

    this.$inspector.innerHTML = `
      <div class="insp-head">
        <div class="insp-title">${def.icon} ${def.name} · Lv.${tower.level}/${MAX_TOWER_LEVEL}</div>
        <button class="insp-close" id="insp-close" title="關閉 (Esc)">✕</button>
      </div>
      ${ownerTag}
      <div class="insp-stats">
        傷害 <b>${stats.damage}</b> · 攻速 <b>${stats.fireRate}/s</b> · 射程 <b>${stats.range}</b>
        ${extras.length ? `<br/>${extras.join(' · ')}` : ''}
      </div>
      <button class="insp-btn upgrade" id="insp-upgrade" ${canUpgrade ? '' : 'disabled'}>${upgradeLabel}</button>
      <button class="insp-btn" id="insp-target">🎯 目標：${TARGETING_LABELS[tower.targeting] || tower.targeting}</button>
      <div class="insp-rune-box">
        <div class="insp-rune-cur">
          <span>${curRuneDef ? `已鑲嵌：${curRuneDef.icon} ${curRuneDef.name}` : '💎 符文槽：空'}</span>
          ${curRuneDef ? `<button class="rune-chip unsocket" id="insp-unsocket">卸下</button>` : ''}
        </div>
        ${
          s.runeInventory.length > 0
            ? `<div class="insp-rune-list">${s.runeInventory
                .map((r) => {
                  const rd = RUNES[r.runeId];
                  return `<button class="rune-chip" data-rune-uid="${r.uid}" title="${rd.desc}">${rd.icon} ${rd.name}</button>`;
                })
                .join('')}</div>`
            : `<small style="color:var(--muted);font-size:10.5px;">背包無閒置符文</small>`
        }
      </div>
      <button class="insp-btn sell" id="insp-sell">💰 出售 (+${stats.sellRefund}g · 70%)${curRuneDef ? ' · 返還符文' : ''}</button>
    `;

    this.$inspector.classList.remove('hidden');
    this.$inspector.querySelector('#insp-close').addEventListener('click', () => this.actions.closeInspector());
    this.$inspector.querySelector('#insp-upgrade').addEventListener('click', () => this.actions.upgradeSelectedTower());
    this.$inspector.querySelector('#insp-target').addEventListener('click', () => this.actions.cycleSelectedTargeting());
    this.$inspector.querySelector('#insp-sell').addEventListener('click', () => this.actions.sellSelectedTower());
    const unsocketBtn = this.$inspector.querySelector('#insp-unsocket');
    if (unsocketBtn) {
      unsocketBtn.addEventListener('click', () => this.actions.unsocketSelectedRune());
    }
    this.$inspector.querySelectorAll('[data-rune-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.socketSelectedRune(Number(btn.dataset.runeUid));
      });
    });
  }

  syncWavePreviewAndBoss() {
    const s = this.state;
    const boss = getActiveBoss(s);
    if (boss) {
      this.$bossWrap.classList.remove('hidden');
      this.$bossName.textContent = `${boss.icon || '👑'} ${boss.name}`;
      this.$bossHp.textContent = `${Math.ceil(Math.max(0, boss.hp))} / ${boss.maxHp}`;
      const pct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
      this.$bossFill.style.width = `${pct.toFixed(1)}%`;
    } else {
      this.$bossWrap.classList.add('hidden');
    }

    const summary = getNextWaveSummary(s);
    if (summary && (s.phase === 'prep' || s.phase === 'reward')) {
      const pKey = `${s.phase}|${summary.waveNumber}|${summary.groups.map((g) => `${g.type}:${g.count}`).join(',')}`;
      if (pKey !== this.lastPreviewKey) {
        this.lastPreviewKey = pKey;
        const chips = summary.groups.map((g) => `<span>${g.icon}×${g.count}</span>`).join(' ');
        const tag = summary.isBossWave
          ? `<span class="preview-tag boss">👑 BOSS 波</span>`
          : summary.introDef
            ? `<span class="preview-tag">✨ 新敵人：${summary.introDef.name}</span>`
            : '';
        this.$previewPill.innerHTML = `<span>下一波預告：</span>${chips}${tag}`;
        this.$previewPill.classList.toggle('boss', summary.isBossWave);
      }
      this.$previewPill.classList.remove('hidden');
    } else {
      this.$previewPill.classList.add('hidden');
    }
  }

  syncRewardModal() {
    const s = this.state;
    if (s.phase !== 'reward') {
      if (this.lastRewardKey !== '') {
        this.lastRewardKey = '';
        this.$rewardOverlay.classList.add('hidden');
      }
      return;
    }

    if (s.pendingRewards.length === 0) {
      if (this.lastRewardKey !== `wait|${s.waveIndex}`) {
        this.lastRewardKey = `wait|${s.waveIndex}`;
        this.$rewardTitle.textContent = `🏆 第 ${s.waveIndex} 波守住！`;
        this.$rewardSub.textContent = '合作模式需要兩位玩家都完成選擇後才會進入下一回合';
        this.$rewardGrid.classList.add('hidden');
        this.$rewardWaiting.classList.remove('hidden');
        this.$rewardOverlay.classList.remove('hidden');
      }
      return;
    }

    const rKey = `${s.waveIndex}|${s.pendingRewards.map((r) => r.id).join(',')}`;
    if (rKey === this.lastRewardKey) return;
    this.lastRewardKey = rKey;

    this.$rewardGrid.classList.remove('hidden');
    this.$rewardWaiting.classList.add('hidden');
    this.$rewardTitle.textContent = `🏆 第 ${s.waveIndex} 波守住！選擇 1 項戰術獎勵`;
    this.$rewardSub.textContent = '選擇 1 項戰術獎勵（備戰倒數已暫停，可按 1 / 2 / 3）';
    this.$rewardGrid.innerHTML = s.pendingRewards
      .map(
        (r, idx) => `
        <button class="reward-choice" data-reward-idx="${idx}">
          <span class="rc-cat ${r.kind === 'rune' ? 'rune' : ''}">${r.category}</span>
          <span class="rc-icon">${r.icon}</span>
          <span class="rc-title">${r.title}</span>
          <span class="rc-desc">${r.desc}</span>
          <span class="rc-key">[${idx + 1}]</span>
        </button>`
      )
      .join('');
    this.$rewardGrid.querySelectorAll('[data-reward-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.pickReward(Number(btn.dataset.rewardIdx));
      });
    });
    this.$rewardOverlay.classList.remove('hidden');
  }

  sync(preview = null) {
    const s = this.state;
    const { remaining, total } = getWaveEnemyCounts(s);

    this.$hp.textContent = `${s.coreHp}/${s.maxCoreHp}`;
    this.$gold.textContent = `${s.gold}`;
    const shownWave = Math.min(s.waveIndex + 1, s.waves.length);
    this.$wave.textContent = `${shownWave}/${s.waves.length}`;
    this.$monsters.textContent = `${remaining}/${total}`;

    if (s.runeInventory.length > 0) {
      this.$runesBadge.classList.remove('hidden');
      this.$runes.textContent = `${s.runeInventory.length}`;
    } else {
      this.$runesBadge.classList.add('hidden');
    }

    const isOnlineCoop = this.netMeta.online && s.mode === 'coop';
    if (isOnlineCoop && Array.isArray(s.players)) {
      const localIdx = s.localPlayerIndex || 0;
      const peerIdx = 1 - localIdx;
      const peer = s.players[peerIdx];
      const myTurn = s.coopBlockTurnIndex === localIdx;
      this.$coopTurn.classList.remove('hidden');
      this.$coopTurn.classList.toggle('waiting', !myTurn);
      this.$coopTurn.textContent =
        s.phase === 'prep'
          ? myTurn
            ? `${localIdx === 0 ? '🔵' : '🩷'} 輪到你放牆`
            : '⏳ 等待隊友放牆'
          : localIdx === 0
            ? '🔵 P1 房主'
            : '🩷 P2 隊友';

      const rtt = this.netMeta.rttMs != null ? ` · 🟢 ${this.netMeta.rttMs}ms` : '';
      this.$coopPeer.classList.remove('hidden');
      this.$coopPeer.textContent = `👥 隊友 ${peer?.gold ?? 0}g${rtt}`;
      this.$coopDisconnect.classList.toggle('hidden', !this.netMeta.peerDisconnected);
    } else {
      this.$coopTurn.classList.add('hidden');
      this.$coopPeer.classList.add('hidden');
      this.$coopDisconnect.classList.add('hidden');
    }

    if (preview && preview.ok && preview.delta !== 0) {
      const sign = preview.delta > 0 ? '+' : '';
      this.$path.textContent = `${s.totalPathLength} → ${preview.nextDist} (${sign}${preview.delta})`;
      this.$pathBadge.classList.add('badge-boost');
      this.$pathBadge.classList.remove('badge-warn');
    } else if (preview && !preview.ok) {
      this.$path.textContent = `${s.totalPathLength}（不可放）`;
      this.$pathBadge.classList.add('badge-warn');
      this.$pathBadge.classList.remove('badge-boost');
    } else {
      this.$path.textContent = `${s.totalPathLength} 格`;
      this.$pathBadge.classList.remove('badge-boost', 'badge-warn');
    }

    this.syncTimerOnly();
    this.syncWavePreviewAndBoss();
    this.syncInspector();
    this.syncRewardModal();
    this.syncTray();

    this.$speed.textContent = `${s.speed}×`;
    this.$blockRem.textContent = `${s.hand.length}/${s.blocksPerRound}`;

    const isGuest = isOnlineCoop && this.netMeta.role === 'join';
    if (s.phase === 'prep') {
      this.$btnWave.disabled = false;
      if (isGuest) {
        const myReady = !!s.players?.[1]?.ready;
        this.$btnWave.textContent = myReady ? '✅ 已就緒（取消）' : '✓ 準備下一波';
        this.$btnWave.title = '通知房主你已準備好開始下一波';
      } else {
        const peerReady = isOnlineCoop && !!s.players?.[1]?.ready;
        const discardTag = s.hand.length > 0 ? ` · 棄餘${s.hand.length}` : '';
        const readyTag = peerReady ? ' · 隊友就緒!' : '';
        this.$btnWave.textContent = `下一波 ${shownWave}${discardTag}${readyTag}`;
        this.$btnWave.title = s.hand.length > 0
          ? `開始第 ${shownWave} 波（未使用的 ${s.hand.length} 件方塊會銷毀）`
          : `開始第 ${shownWave} 波 (Space)`;
      }
    } else if (s.phase === 'reward') {
      this.$btnWave.disabled = true;
      this.$btnWave.textContent = '請選擇獎勵';
      this.$btnWave.title = '';
    } else if (s.phase === 'combat') {
      this.$btnWave.disabled = true;
      this.$btnWave.textContent = `戰鬥中 ${remaining}/${total}`;
      this.$btnWave.title = '';
    } else {
      this.$btnWave.disabled = true;
      this.$btnWave.textContent = s.phase === 'victory' ? '已通關' : '城堡陷落';
    }

    if (s.phase === 'victory' || s.phase === 'defeat') {
      this.$overlay.classList.remove('hidden');
      this.$overlayTitle.textContent = s.phase === 'victory' ? '🎉 守城勝利！' : '🏰 城堡陷落';
      this.$overlaySub.textContent = `最終迷宮總長度：${s.totalPathLength} 格 · 剩餘金幣：${s.gold}g · 已獲獎勵：${s.acquiredRewards.length} 項`;
      if (this.netMeta.online && this.netMeta.rematchRequested) {
        this.$btnRestart.disabled = true;
        this.$btnRestart.textContent = '等待隊友同意再戰…';
      } else {
        this.$btnRestart.disabled = false;
        this.$btnRestart.textContent = '再戰一局';
      }
    } else {
      this.$overlay.classList.add('hidden');
    }
  }

  setMuteIcon(muted) {
    this.$mute.textContent = muted ? '🔇' : '🔊';
  }

  showToast(msg, tone = 'info', durationMs = null) {
    if (!msg) return;
    const ms = durationMs ?? (tone === 'warn' ? 1500 : 1350);
    this.$toast.textContent = msg;
    this.$toast.className = `hud-toast show ${tone}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.$toast.classList.remove('show');
    }, ms);
  }
}
