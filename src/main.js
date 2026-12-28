// Drop Defence v3.0 — M2 Towers, Runes, 3-Pick-1 Rewards & 12 Waves entry point
import * as THREE from 'three';
import { RUNES, TARGETING_LABELS, TOWER_KEYS } from './core/constants.js';
import {
  canPlaceTower,
  clearTool,
  createGameState,
  cycleTowerTargeting,
  drainEvents,
  getTowerAtCell,
  pickReward,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  rotateSelection,
  selectHandCard,
  sellTower,
  setSelectedTowerType,
  setTool,
  socketRune,
  startNextWave,
  stepSimulation,
  toggleSpeed,
  unsocketRune,
  upgradeTower,
} from './core/sim.js';
import { DioramaRenderer } from './render/diorama.js';
import { HudController } from './ui/hud.js';
import { isMuted, setMuted, sfx } from './audio/sfx.js';

let state;
let diorama;
let hud;
let timer;
const heldKeys = new Set();

function handleStartWave(isTimeout = false) {
  const res = startNextWave(state, { isTimeout });
  if (res.ok) {
    if (res.isBossWave) sfx.bossAlert();
    else sfx.waveStart();
    diorama.syncPreview();
    const discardNote = res.discarded > 0 ? `（已銷毀 ${res.discarded} 件未用方塊）` : '';
    const bonusNote = res.earlyBonus > 0 ? ` · 提早獎勵 +${res.earlyBonus}g` : '';
    const bossNote = res.isBossWave ? ' · ⚠️ BOSS 來襲！' : '';
    hud.showToast(
      `第 ${state.waveIndex + 1} 波來襲！共 ${res.totalEnemies} 隻怪物${bonusNote}${discardNote}${bossNote}`,
      res.isBossWave ? 'warn' : 'info'
    );
  }
  hud.sync(diorama.currentPreview);
}

function handleActionAt(col, row) {
  if (state.phase === 'reward') return;

  const existing = getTowerAtCell(state, col, row);

  // Idle / Inspect mode: click tower to inspect, click elsewhere to dismiss inspector silently
  if (state.tool === 'none') {
    state.selectedTowerId = existing ? existing.id : null;
    diorama.clearSelection();
    diorama.syncPreview();
    hud.showConfirmButton(false);
    hud.sync(null);
    return;
  }

  // Clicking an existing tower opens its Inspector and clears active build ghost
  if (existing && (state.tool === 'tower' || state.phase === 'combat' || state.hand.length === 0)) {
    state.selectedTowerId = existing.id;
    clearTool(state);
    diorama.clearSelection();
    diorama.syncPreview();
    hud.showConfirmButton(false);
    hud.sync(null);
    return;
  }

  state.selectedTowerId = null;

  if (state.tool === 'block') {
    const res = placeSelectedBlock(state, col, row);
    if (res.ok) {
      sfx.blockPlace();
      if (res.delta > 0) {
        hud.showToast(`路徑延長 +${res.delta} 格！（餘 ${res.remaining} 件）`, 'good');
      } else if (res.remaining === 0) {
        hud.showToast('本回合方塊已用完，可架塔或點擊下一波', 'info');
      }
      diorama.clearSelection();
      hud.showConfirmButton(false);
    } else {
      sfx.blockInvalid();
      hud.showToast(res.reason || '無法放置', 'warn');
    }
  } else {
    const res = placeTower(state, col, row, state.selectedTowerType);
    if (res.ok) {
      sfx.towerPlace();
      diorama.clearSelection();
      hud.showConfirmButton(false);
    } else {
      sfx.blockInvalid();
      hud.showToast(res.reason || '無法建塔', 'warn');
    }
  }
  hud.sync(null);
}

function boot(seed = Date.now() & 0xfffffff) {
  if (diorama) diorama.dispose();
  if (timer) timer.dispose();
  heldKeys.clear();

  state = createGameState({ preset: 'solo', seed });

  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud-root');

  const actions = {
    toggleViewMode: () => {
      diorama.toggleCameraMode();
      sfx.rotate();
      hud.updateCameraUI(diorama.getCameraState());
    },
    setElevationDeg: (deg) => {
      diorama.setElevationDeg(deg);
      hud.updateCameraUI(diorama.getCameraState());
    },
    nudgeCamera: (deltaRad) => {
      if (diorama.cameraMode === 'topdown') return;
      diorama.rotateYaw(deltaRad);
      sfx.rotate();
    },
    resetNorth: () => {
      if (diorama.cameraMode === 'topdown') return;
      diorama.resetNorth();
      sfx.rotate();
    },
    rotateBlock: () => {
      rotateSelection(state, 1);
      sfx.rotate();
      diorama.syncPreview();
      hud.sync(diorama.currentPreview);
    },
    selectCard: (idx) => {
      hud.dockTab = 'block';
      selectHandCard(state, idx, { toggle: true });
      diorama.clearSelection();
      hud.showConfirmButton(false);
      diorama.syncPreview();
      hud.sync(diorama.currentPreview);
    },
    selectTowerType: (type) => {
      hud.dockTab = 'tower';
      setSelectedTowerType(state, type, { toggle: true });
      diorama.clearSelection();
      hud.showConfirmButton(false);
      diorama.syncPreview();
      hud.sync(null);
    },
    cancelTool: () => {
      clearTool(state);
      diorama.clearSelection();
      hud.showConfirmButton(false);
      hud.sync(null);
    },
    toggleTool: (tool) => {
      hud.dockTab = tool === 'tower' ? 'tower' : 'block';
      if (state.tool === hud.dockTab) {
        clearTool(state);
      } else if (hud.dockTab === 'block' && (state.phase !== 'prep' || state.hand.length === 0)) {
        clearTool(state);
      } else {
        setTool(state, hud.dockTab);
      }
      diorama.clearSelection();
      hud.showConfirmButton(false);
      diorama.syncPreview();
      hud.sync(null);
    },
    setTool: (tool) => {
      if (tool === 'block' || tool === 'tower') hud.dockTab = tool;
      setTool(state, tool);
      diorama.clearSelection();
      hud.showConfirmButton(false);
      hud.sync(null);
    },
    closeInspector: () => {
      state.selectedTowerId = null;
      diorama.syncPreview();
      hud.sync(null);
    },
    upgradeSelectedTower: () => {
      if (state.selectedTowerId == null) return;
      const res = upgradeTower(state, state.selectedTowerId);
      if (res.ok) {
        sfx.upgrade();
        hud.showToast(`升級至 Lv.${res.tower.level}（-${res.cost}g）`, 'good');
      } else {
        sfx.blockInvalid();
        hud.showToast(res.reason || '無法升級', 'warn');
      }
      hud.sync(null);
    },
    sellSelectedTower: () => {
      if (state.selectedTowerId == null) return;
      const res = sellTower(state, state.selectedTowerId);
      if (res.ok) {
        sfx.sell();
        const runeNote = res.returnedRune ? `（已返還 ${RUNES[res.returnedRune.runeId]?.name || '符文'}）` : '';
        hud.showToast(`已出售防禦塔 +${res.refund}g${runeNote}`, 'info');
        diorama.syncPreview();
      }
      hud.sync(null);
    },
    cycleSelectedTargeting: () => {
      if (state.selectedTowerId == null) return;
      const res = cycleTowerTargeting(state, state.selectedTowerId);
      if (res.ok) {
        sfx.rotate();
        hud.showToast(`目標模式：${TARGETING_LABELS[res.targeting]}`, 'info');
      }
      hud.sync(null);
    },
    socketSelectedRune: (runeUid) => {
      if (state.selectedTowerId == null) return;
      const res = socketRune(state, state.selectedTowerId, runeUid);
      if (res.ok) {
        sfx.runeSocket();
        hud.showToast(`已鑲嵌 ${RUNES[res.rune.runeId]?.name || '符文'}`, 'good');
      } else {
        sfx.blockInvalid();
        hud.showToast(res.reason || '無法鑲嵌', 'warn');
      }
      hud.sync(null);
    },
    unsocketSelectedRune: () => {
      if (state.selectedTowerId == null) return;
      const res = unsocketRune(state, state.selectedTowerId);
      if (res.ok) {
        sfx.rotate();
        hud.showToast(`已卸下 ${RUNES[res.rune.runeId]?.name || '符文'}`, 'info');
      }
      hud.sync(null);
    },
    pickReward: (idx) => {
      const res = pickReward(state, idx);
      if (res.ok) {
        sfx.rewardPick();
        hud.showToast(`獲得獎勵：${res.reward.title}！`, 'good');
        diorama.syncPreview();
      }
      hud.sync(null);
    },
    toggleSpeed: () => {
      toggleSpeed(state);
      hud.sync(diorama.currentPreview);
    },
    toggleMute: () => {
      const next = !isMuted();
      setMuted(next);
      hud.setMuteIcon(next);
    },
    confirmTouch: () => {
      if (diorama.selectedCell) {
        handleActionAt(diorama.selectedCell.col, diorama.selectedCell.row);
      }
    },
    startWave: () => handleStartWave(false),
    restart: () => boot(),
  };

  hud = new HudController(hudRoot, state, actions);

  diorama = new DioramaRenderer(canvas, state, {
    getBlockPreview: (col, row) => previewSelectedBlock(state, col, row),
    getTowerPreview: (col, row) => canPlaceTower(state, col, row, state.selectedTowerType),
    onCellClick: (col, row) => handleActionAt(col, row),
    onCancelSelection: () => {
      if (state.tool !== 'none') {
        actions.cancelTool();
      } else if (state.selectedTowerId != null) {
        actions.closeInspector();
      }
    },
    onTouchSelect: () => hud.showConfirmButton(true),
    onPreviewChange: (preview) => hud.sync(preview),
    onCameraChange: (camState) => hud.updateCameraUI(camState),
    onCameraTick: (camState) => hud.updateCameraUI(camState),
  });
  hud.updateCameraUI(diorama.getCameraState());

  window.ddApp = { state, diorama, actions, hud };

  timer = new THREE.Timer();
  timer.connect(document);

  let hudAccum = 0;
  diorama.renderer.setAnimationLoop(() => {
    timer.update();
    const dt = Math.min(Math.max(timer.getDelta(), 0), 0.1);

    // Smooth continuous Q/E horizontal rotation and W/S (or Up/Down) 45°-55° pitch adjustment in 2.5D mode
    if (diorama.cameraMode === '2.5d') {
      const rotSpeed = 1.65;
      const pitchSpeed = 0.35;
      if (heldKeys.has('q')) diorama.rotateYaw(-rotSpeed * dt);
      if (heldKeys.has('e')) diorama.rotateYaw(rotSpeed * dt);
      if (heldKeys.has('w') || heldKeys.has('arrowup')) diorama.adjustElevation(pitchSpeed * dt);
      if (heldKeys.has('s') || heldKeys.has('arrowdown')) diorama.adjustElevation(-pitchSpeed * dt);
    }

    stepSimulation(state, dt);
    const events = drainEvents(state);
    if (events.length > 0) {
      diorama.consumeEvents(events);
      for (const ev of events) {
        if (ev.type === 'tower_shot') sfx.shot();
        else if (ev.type === 'enemy_killed') sfx.kill();
        else if (ev.type === 'core_hit') sfx.coreHit();
        else if (ev.type === 'splash_hit' && ev.kind === 'mortar') sfx.mortarBoom();
        else if (ev.type === 'prep_timeout') {
          sfx.waveStart();
          hud.showToast('備戰時間到！自動進入下一波', 'warn');
        } else if (ev.type === 'wave_cleared') {
          sfx.waveClear();
          hud.showToast(`第 ${ev.wave} 波守住！+${ev.bonus}g`, 'good');
        } else if (ev.type === 'prep_started') {
          hud.showToast(`重新抽取 ${ev.cards} 件方塊（限時 ${Math.round(ev.timer)} 秒）`, 'info');
          diorama.syncPreview();
        }
      }
      hud.sync(diorama.currentPreview);
    } else if (state.phase === 'prep' || state.phase === 'reward') {
      hud.syncTimerOnly();
    }

    hudAccum += dt;
    if (hudAccum >= 0.2) {
      hudAccum = 0;
      if (state.phase === 'combat') hud.sync(diorama.currentPreview);
    }

    diorama.update(dt, timer.getElapsed());
  });
}

window.addEventListener('keydown', (e) => {
  if (!state || !diorama) return;
  const k = e.key.toLowerCase();
  heldKeys.add(k);

  if (state.phase === 'reward') {
    if (k === '1' || k === '2' || k === '3') {
      window.ddApp?.actions.pickReward(Number(k) - 1);
    }
    return;
  }

  if (k === 'escape') {
    if (state.selectedTowerId != null) {
      window.ddApp?.actions.closeInspector();
    } else if (state.tool !== 'none') {
      window.ddApp?.actions.cancelTool();
    }
  } else if (k === 'r') {
    rotateSelection(state, 1);
    sfx.rotate();
    diorama.syncPreview();
    hud.sync(diorama.currentPreview);
  } else if (k === 'v') {
    diorama.toggleCameraMode();
    sfx.rotate();
    hud.updateCameraUI(diorama.getCameraState());
  } else if (['1', '2', '3', '4', '5'].includes(k)) {
    const idx = Number(k) - 1;
    if (hud.dockTab === 'tower' || state.tool === 'tower') {
      const key = TOWER_KEYS[idx];
      if (key) window.ddApp?.actions.selectTowerType(key);
    } else if (idx < 3) {
      window.ddApp?.actions.selectCard(idx);
    }
  } else if (k === 't') {
    window.ddApp?.actions.toggleTool(hud.dockTab === 'tower' ? 'block' : 'tower');
  } else if (e.code === 'Space') {
    e.preventDefault();
    handleStartWave(false);
  }
});

window.addEventListener('keyup', (e) => {
  heldKeys.delete(e.key.toLowerCase());
});
window.addEventListener('blur', () => heldKeys.clear());

try {
  boot();
} catch (err) {
  const banner = document.getElementById('error-banner');
  if (banner) {
    banner.hidden = false;
    banner.textContent = `渲染初始化失敗：${err?.message || err}`;
  }
  console.error(err);
}
