// Drop Defence v3.0 — Outdoor Storybook responsive HUD (M1.3)
import { TETROMINOES, TOWERS, rotateOffsets } from '../core/constants.js';
import { getWaveEnemyCounts } from '../core/sim.js';

function makeMiniShapeSvg(shapeId) {
  const def = TETROMINOES[shapeId];
  if (!def) return '';
  // Always render card icon in its canonical unrotated orientation (0) so pressing R never spins the dock!
  const pts = rotateOffsets(def.cells, 0);
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of pts) {
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const sz = 11;
  const pad = 2;
  const w = (maxX + 1) * sz + pad * 2;
  const h = (maxY + 1) * sz + pad * 2;
  const rects = pts
    .map(
      ([x, y]) =>
        `<rect x="${pad + x * sz}" y="${pad + y * sz}" width="${sz - 1.5}" height="${sz - 1.5}" rx="1.8" fill="${def.color}" stroke="${def.baseColor || '#151c2e'}" stroke-width="1.2"/>`
    )
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${Math.min(44, w)}" height="${Math.min(34, h)}">${rects}</svg>`;
}

export class HudController {
  constructor(root, state, actions) {
    this.root = root;
    this.state = state;
    this.actions = actions;
    this.toastTimer = null;
    this.lastTimerSec = null;
    this.lastHandKey = '';
    this.renderShell();
  }

  renderShell() {
    this.root.innerHTML = `
      <header class="hud-top">
        <div class="hud-group">
          <div class="badge badge-hp" title="城堡生命">🏰 <span id="hud-hp"></span></div>
          <div class="badge badge-gold" title="金幣">🪙 <span id="hud-gold"></span></div>
          <div class="badge" title="波次">⚔️ <span id="hud-wave"></span></div>
          <div class="badge badge-monsters" id="hud-monsters-badge" title="剩餘怪物 / 本波怪物總數">👾 <span id="hud-monsters"></span></div>
          <div class="badge badge-path" id="hud-path-badge" title="怪物總路徑長度">🧭 <span id="hud-path"></span></div>
          <div class="badge badge-timer" id="hud-timer-badge" title="備戰剩餘時間">⏱ <span id="hud-timer"></span></div>
        </div>
        <div class="hud-group">
          <button class="hud-btn view-toggle-btn" id="btn-view-mode" title="切換 2.5D / 北上俯瞰 (V)">🎥 2.5D</button>
          <div class="elev-pill" id="elev-pill" title="調整仰角 (45°–55°)">
            <label for="slider-elev">📐 <span id="hud-elev">50°</span></label>
            <input id="slider-elev" type="range" min="45" max="55" step="1" value="50" />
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

      <div class="hud-hint">拖曳旋轉 360° / 調仰角 45–55° · V 俯瞰 · R 轉方塊 · Space 開波</div>
      <div id="hud-toast" class="hud-toast" aria-live="polite"></div>

      <div id="hud-overlay" class="hud-overlay hidden">
        <div class="overlay-card">
          <h2 id="overlay-title"></h2>
          <p id="overlay-sub"></p>
          <button class="cta-btn" id="btn-restart">再戰一局</button>
        </div>
      </div>

      <footer class="hud-bottom">
        <div class="dock-panel">
          <div class="tool-toggle">
            <button class="tool-btn active" id="tool-block">🧱 石牆 <small id="block-rem">3/3</small></button>
            <button class="tool-btn" id="tool-tower">🏹 箭塔 <small>${TOWERS.arrow.cost}g</small></button>
          </div>
          <div class="hand-bar" id="hand-bar"></div>
          <div class="dock-actions">
            <button class="hud-btn" id="btn-rotate" title="旋轉方塊 (R)">↻ R</button>
            <button class="hud-btn confirm-btn hidden" id="btn-confirm">✓ 確認放置</button>
            <button class="cta-btn" id="btn-wave">開波 (Space)</button>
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
    this.$toolBlock = this.root.querySelector('#tool-block');
    this.$blockRem = this.root.querySelector('#block-rem');
    this.$toolTower = this.root.querySelector('#tool-tower');
    this.$handBar = this.root.querySelector('#hand-bar');
    this.$btnRotate = this.root.querySelector('#btn-rotate');
    this.$btnConfirm = this.root.querySelector('#btn-confirm');
    this.$btnWave = this.root.querySelector('#btn-wave');
    this.$toast = this.root.querySelector('#hud-toast');
    this.$overlay = this.root.querySelector('#hud-overlay');
    this.$overlayTitle = this.root.querySelector('#overlay-title');
    this.$overlaySub = this.root.querySelector('#overlay-sub');

    this.$viewBtn.addEventListener('click', () => this.actions.toggleViewMode());
    this.$elevSlider.addEventListener('input', (e) => this.actions.setElevationDeg(Number(e.target.value)));
    this.$camL.addEventListener('click', () => this.actions.nudgeCamera(-Math.PI / 4));
    this.$camR.addEventListener('click', () => this.actions.nudgeCamera(Math.PI / 4));
    this.$compass.addEventListener('click', () => this.actions.resetNorth());
    this.$speed.addEventListener('click', () => this.actions.toggleSpeed());
    this.$mute.addEventListener('click', () => this.actions.toggleMute());
    this.$toolBlock.addEventListener('click', () => this.actions.setTool('block'));
    this.$toolTower.addEventListener('click', () => this.actions.setTool('tower'));
    this.$btnRotate.addEventListener('click', () => this.actions.rotateBlock());
    this.$btnConfirm.addEventListener('click', () => this.actions.confirmTouch());
    this.$btnWave.addEventListener('click', () => this.actions.startWave());
    this.root.querySelector('#btn-restart').addEventListener('click', () => this.actions.restart());

    this.sync();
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
      if (document.activeElement !== this.$elevSlider) {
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

  sync(preview = null) {
    const s = this.state;
    const { remaining, total } = getWaveEnemyCounts(s);

    this.$hp.textContent = `${s.coreHp}/${s.maxCoreHp}`;
    this.$gold.textContent = `${s.gold}`;
    const shownWave = Math.min(s.waveIndex + 1, s.waves.length);
    this.$wave.textContent = `${shownWave}/${s.waves.length}`;
    this.$monsters.textContent = `${remaining}/${total}`;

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

    this.$speed.textContent = `${s.speed}×`;
    this.$blockRem.textContent = `${s.hand.length}/${s.blocksPerRound}`;
    this.$toolBlock.classList.toggle('active', s.tool === 'block');
    this.$toolBlock.classList.toggle('depleted', s.phase !== 'prep' || s.hand.length === 0);
    this.$toolTower.classList.toggle('active', s.tool === 'tower');
    this.$btnRotate.style.display = s.tool === 'block' && s.phase === 'prep' && s.hand.length > 0 ? '' : 'none';

    // NOTE: s.rotation is intentionally excluded from handKey so rotating a placed piece never spins/re-renders bottom cards!
    const handKey = `${s.phase}|${s.tool}|${s.selectedHandIndex}|${s.hand.map((c) => c.uid).join(',')}`;
    if (handKey !== this.lastHandKey) {
      this.lastHandKey = handKey;
      if (s.tool !== 'block') {
        this.$handBar.style.display = 'none';
      } else {
        this.$handBar.style.display = 'flex';
        if (s.phase === 'combat') {
          this.$handBar.innerHTML = `<div class="hand-status">戰鬥中 — 守完本波重抽 3 件</div>`;
        } else if (s.hand.length === 0) {
          this.$handBar.innerHTML = `<div class="hand-status done">本回合 3 件方塊已用完</div>`;
        } else {
          this.$handBar.innerHTML = s.hand
            .map(
              (card, idx) =>
                `<button class="card-chip ${idx === s.selectedHandIndex ? 'selected' : ''}" data-idx="${idx}" title="選擇方塊 ${card.shapeId}">
                  ${makeMiniShapeSvg(card.shapeId)}
                  <span>${card.shapeId}</span>
                </button>`
            )
            .join('');
          this.$handBar.querySelectorAll('.card-chip').forEach((btn) => {
            btn.addEventListener('click', () => {
              this.actions.selectCard(Number(btn.dataset.idx));
            });
          });
        }
      }
    }

    if (s.phase === 'prep') {
      this.$btnWave.disabled = false;
      const discardTag = s.hand.length > 0 ? ` · 棄餘${s.hand.length}` : '';
      this.$btnWave.textContent = `開波 ${shownWave}${discardTag}`;
      this.$btnWave.title = s.hand.length > 0
        ? `直接開始第 ${shownWave} 波（未使用的 ${s.hand.length} 件方塊會銷毀）`
        : `開始第 ${shownWave} 波 (Space)`;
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
      this.$overlaySub.textContent = `最終迷宮總長度：${s.totalPathLength} 格 · 剩餘金幣：${s.gold}g`;
    } else {
      this.$overlay.classList.add('hidden');
    }
  }

  setMuteIcon(muted) {
    this.$mute.textContent = muted ? '🔇' : '🔊';
  }

  showConfirmButton(visible) {
    this.$btnConfirm.classList.toggle('hidden', !visible);
  }

  showToast(msg, tone = 'info') {
    if (!msg) return;
    this.$toast.textContent = msg;
    this.$toast.className = `hud-toast show ${tone}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.$toast.classList.remove('show');
    }, 2000);
  }
}
