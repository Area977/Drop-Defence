// Drop Defence v3.0 — Outdoor Storybook responsive HUD (M2 Towers, Runes, Rewards & 12 Waves)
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

function makeMiniShapeSvg(shapeId) {
  const def = TETROMINOES[shapeId];
  if (!def) return '';
  // Always render card icon in canonical unrotated orientation (0) so pressing R never spins the dock!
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
    this.lastInspectorKey = '';
    this.lastRewardKey = '';
    this.lastPreviewKey = '';
    this.dockTab = 'block'; // keeps current tab visible when tool === 'none'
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
          <div class="badge badge-runes hidden" id="hud-runes-badge" title="背包中未鑲嵌符文">💎 <span id="hud-runes">0</span></div>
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

      <div class="hud-subbar">
        <div class="wave-preview-pill hidden" id="wave-preview-pill"></div>
        <div class="boss-bar-wrap hidden" id="boss-bar-wrap">
          <div class="boss-bar-head">
            <span id="boss-bar-name"></span>
            <span id="boss-bar-hp"></span>
          </div>
          <div class="boss-bar-track"><div class="boss-bar-fill" id="boss-bar-fill" style="width:100%"></div></div>
        </div>
      </div>

      <aside class="inspector-panel hidden" id="inspector-panel"></aside>

      <div class="hud-hint">拖曳旋轉 / 調仰角 · 右鍵/Esc 取消點選 · V 俯瞰 · R 轉方塊 · Space 下一波</div>
      <div id="hud-toast" class="hud-toast" aria-live="polite"></div>

      <div id="hud-reward-overlay" class="hud-overlay hidden">
        <div class="reward-card-wrap">
          <h2 id="reward-title"></h2>
          <p class="reward-sub">選擇 1 項戰術獎勵（備戰倒數已暫停，可按 1 / 2 / 3）</p>
          <div class="reward-grid" id="reward-grid"></div>
        </div>
      </div>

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
            <button class="tool-btn active" id="tool-none" title="取消點選 / 檢視地形與點擊防禦塔 (Esc / 右鍵)">✋ 檢視</button>
            <button class="tool-btn" id="tool-block">🧱 石牆 <small id="block-rem">3/3</small></button>
            <button class="tool-btn" id="tool-tower">🏰 建塔</button>
          </div>
          <div class="hand-bar" id="hand-bar"></div>
          <div class="dock-actions">
            <button class="hud-btn" id="btn-rotate" title="旋轉方塊 (R)">↻ R</button>
            <button class="hud-btn confirm-btn hidden" id="btn-confirm">✓ 確認放置</button>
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
    this.$previewPill = this.root.querySelector('#wave-preview-pill');
    this.$bossWrap = this.root.querySelector('#boss-bar-wrap');
    this.$bossName = this.root.querySelector('#boss-bar-name');
    this.$bossHp = this.root.querySelector('#boss-bar-hp');
    this.$bossFill = this.root.querySelector('#boss-bar-fill');
    this.$inspector = this.root.querySelector('#inspector-panel');
    this.$rewardOverlay = this.root.querySelector('#hud-reward-overlay');
    this.$rewardTitle = this.root.querySelector('#reward-title');
    this.$rewardGrid = this.root.querySelector('#reward-grid');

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
    this.$toolNone = this.root.querySelector('#tool-none');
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
    this.$toolNone.addEventListener('click', () => this.actions.cancelTool());
    this.$toolBlock.addEventListener('click', () => this.actions.toggleTool('block'));
    this.$toolTower.addEventListener('click', () => this.actions.toggleTool('tower'));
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
    const invKey = s.runeInventory.map((r) => `${r.uid}:${r.runeId}`).join(',');
    const inspKey = `${tower.id}|${tower.level}|${tower.targeting}|${tower.rune?.uid || 0}|${s.gold}|${invKey}`;
    if (inspKey === this.lastInspectorKey) return;
    this.lastInspectorKey = inspKey;

    const extras = [];
    if (stats.splashRadius > 0) extras.push(`濺射 ${stats.splashRadius.toFixed(2)}`);
    if (stats.slowFactor > 0) extras.push(`緩速 ${Math.round(stats.slowFactor * 100)}%`);
    if (stats.burnDps > 0) extras.push(`灼燒 ${stats.burnDps}/s`);
    if (stats.armorPierce > 0) extras.push(`破甲 ${Math.round(stats.armorPierce * 100)}%`);
    if (stats.chainCount > 0) extras.push(`連鎖 +${stats.chainCount}`);

    const curRuneDef = tower.rune ? RUNES[tower.rune.runeId] : null;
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
    if (s.phase !== 'reward' || s.pendingRewards.length === 0) {
      if (this.lastRewardKey !== '') {
        this.lastRewardKey = '';
        this.$rewardOverlay.classList.add('hidden');
      }
      return;
    }

    const rKey = `${s.waveIndex}|${s.pendingRewards.map((r) => r.id).join(',')}`;
    if (rKey === this.lastRewardKey) return;
    this.lastRewardKey = rKey;

    this.$rewardTitle.textContent = `🏆 第 ${s.waveIndex} 波守住！選擇 1 項戰術獎勵`;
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

    this.$speed.textContent = `${s.speed}×`;
    this.$blockRem.textContent = `${s.hand.length}/${s.blocksPerRound}`;
    this.$toolNone.classList.toggle('active', s.tool === 'none');
    this.$toolBlock.classList.toggle('active', s.tool === 'block');
    this.$toolBlock.classList.toggle('depleted', s.phase !== 'prep' || s.hand.length === 0);
    this.$toolTower.classList.toggle('active', s.tool === 'tower');
    this.$btnRotate.style.display = s.tool === 'block' && s.phase === 'prep' && s.hand.length > 0 ? '' : 'none';

    const handKey =
      this.dockTab === 'tower'
        ? `tower|${s.tool}|${s.selectedTowerType}|${s.gold}`
        : `block|${s.phase}|${s.tool}|${s.selectedHandIndex}|${s.hand.map((c) => c.uid).join(',')}`;
    if (handKey !== this.lastHandKey) {
      this.lastHandKey = handKey;
      this.$handBar.style.display = 'flex';
      if (this.dockTab === 'tower') {
        this.$handBar.innerHTML = TOWER_KEYS.map((key, idx) => {
          const def = TOWERS[key];
          const selected = s.tool === 'tower' && key === s.selectedTowerType;
          const affordable = s.gold >= def.cost;
          return `
            <button class="tower-card ${selected ? 'selected' : ''} ${affordable ? '' : 'unaffordable'}" data-tower-key="${key}" title="${def.name}（${def.desc}）">
              <span class="tc-key">${idx + 1}</span>
              ${def.footprint > 1 ? `<span class="tc-size">${def.footprint}×${def.footprint}</span>` : ''}
              <span class="tc-top">${def.icon} ${def.name}</span>
              <span class="tc-cost">${def.cost}g</span>
            </button>`;
        }).join('');
        this.$handBar.querySelectorAll('[data-tower-key]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.actions.selectTowerType(btn.dataset.towerKey);
          });
        });
      } else if (s.phase === 'combat') {
        this.$handBar.innerHTML = `<div class="hand-status">戰鬥中 — 守完本波重抽 3 件</div>`;
      } else if (s.phase === 'reward') {
        this.$handBar.innerHTML = `<div class="hand-status">請先選擇波次獎勵</div>`;
      } else if (s.hand.length === 0) {
        this.$handBar.innerHTML = `<div class="hand-status done">本回合方塊已用完</div>`;
      } else {
        this.$handBar.innerHTML = s.hand
          .map(
            (card, idx) =>
              `<button class="card-chip ${s.tool === 'block' && idx === s.selectedHandIndex ? 'selected' : ''}" data-idx="${idx}" title="選擇方塊 ${card.shapeId}">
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

    if (s.phase === 'prep') {
      this.$btnWave.disabled = false;
      const discardTag = s.hand.length > 0 ? ` · 棄餘${s.hand.length}` : '';
      this.$btnWave.textContent = `下一波 ${shownWave}${discardTag}`;
      this.$btnWave.title = s.hand.length > 0
        ? `開始第 ${shownWave} 波（未使用的 ${s.hand.length} 件方塊會銷毀）`
        : `開始第 ${shownWave} 波 (Space)`;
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
