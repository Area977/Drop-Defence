// Drop Defence v3.0 — M2 Tabbed Pop-up Trays, Drag-and-Drop Placement & Cancel Zone entry point
import * as THREE from 'three';
import { CELL, RUNES, TARGETING_LABELS } from './core/constants.js';
import { cellIndex } from './core/pathfinding.js';
import {
  canPlaceTower,
  createGameState,
  cycleTowerTargeting,
  drainEvents,
  getTowerAtCell,
  pickReward,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  rotateSelection,
  sellTower,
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
let activeDrag = null;
let appScreen = 'title'; // 'title' | 'playing' | 'closed'
let currentPreset = 'solo';
let exitConfirmOpen = false;
const heldKeys = new Set();

function handleStartWave(isTimeout = false) {
  if (activeDrag) cancelActiveDrag();
  const res = startNextWave(state, { isTimeout });
  if (res.ok) {
    if (res.isBossWave) sfx.bossAlert();
    else sfx.waveStart();
    if (hud.openTab) hud.setOpenTab(null);
    diorama.clearDragPreview();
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

function handleCellClick(col, row) {
  if (appScreen !== 'playing' || state.phase === 'reward' || activeDrag) return;
  const existing = getTowerAtCell(state, col, row);
  state.selectedTowerId = existing ? existing.id : null;
  diorama.syncPreview();
  hud.sync(null);
}

function isOverCancelZone(clientX, clientY) {
  if (!hud) return false;
  const rect = hud.getCancelZoneRect();
  const pad = 14;
  return (
    clientX >= rect.left - pad &&
    clientX <= rect.right + pad &&
    clientY >= rect.top - pad &&
    clientY <= rect.bottom + pad
  );
}

function cancelActiveDrag() {
  if (!activeDrag) return;
  activeDrag = null;
  diorama?.clearDragPreview();
  hud?.setDraggingUI(false, false);
  hud?.sync(null);
}

function startCardDrag(e, payload) {
  if (appScreen !== 'playing' || !state || !diorama || !hud) return;
  if (state.phase === 'reward' || state.phase === 'victory' || state.phase === 'defeat') return;
  if (payload.kind === 'block') {
    if (state.phase !== 'prep' || state.hand.length === 0) return;
    if (payload.handIndex < 0 || payload.handIndex >= state.hand.length) return;
    state.selectedHandIndex = payload.handIndex;
  } else if (payload.kind === 'tower') {
    if (state.phase !== 'prep') {
      sfx.blockInvalid();
      hud.showToast('守城階段無法建造防禦塔（僅可點擊已建塔升級）', 'warn');
      return;
    }
    state.selectedTowerType = payload.towerType;
  }

  state.selectedTowerId = null;
  activeDrag = {
    ...payload,
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    moved: false,
    overCancel: false,
    cell: null,
  };
  hud.setDraggingUI(true, false, payload.label, e.clientX, e.clientY);
  hud.sync(null);
}

function handleDragMove(e) {
  if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
  activeDrag.lastX = e.clientX;
  activeDrag.lastY = e.clientY;
  if (!activeDrag.moved && Math.hypot(e.clientX - activeDrag.startX, e.clientY - activeDrag.startY) > 6) {
    activeDrag.moved = true;
  }

  const overCancel = isOverCancelZone(e.clientX, e.clientY);
  activeDrag.overCancel = overCancel;

  if (overCancel) {
    activeDrag.cell = null;
    diorama.clearDragPreview();
    hud.setDraggingUI(true, true, activeDrag.label, e.clientX, e.clientY);
    return;
  }

  const pickY = e.pointerType === 'touch' ? e.clientY - 36 : e.clientY;
  const cell = diorama.pickCell(e.clientX, pickY);
  activeDrag.cell = cell;
  hud.setDraggingUI(true, false, activeDrag.label, e.clientX, e.clientY);

  if (cell) {
    diorama.setDragPreview({
      kind: activeDrag.kind,
      handIndex: activeDrag.handIndex,
      towerType: activeDrag.towerType,
      cell,
    });
  } else {
    diorama.clearDragPreview();
  }
}

function handleDragEnd(e) {
  if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
  const drag = activeDrag;
  activeDrag = null;
  diorama.clearDragPreview();
  hud.setDraggingUI(false, false);

  // Silent cancel on pointercancel, drop in cancel zone, no real drag move, or outside grid
  if (e.type === 'pointercancel' || drag.overCancel || !drag.moved || !drag.cell) {
    hud.sync(null);
    return;
  }

  if (drag.kind === 'block') {
    state.selectedHandIndex = drag.handIndex;
    const res = placeSelectedBlock(state, drag.cell.col, drag.cell.row);
    if (res.ok) {
      sfx.blockPlace();
      if (res.delta > 0) {
        hud.showToast(`路徑延長 +${res.delta} 格！（餘 ${res.remaining} 件）`, 'good');
      } else if (res.remaining === 0) {
        hud.showToast('本回合方塊已用完', 'info');
      }
      if (state.hand.length === 0 && hud.openTab === 'block') {
        hud.setOpenTab(null);
      }
    } else {
      sfx.blockInvalid();
      hud.showToast(res.reason || '無法放置石牆', 'warn');
    }
  } else if (drag.kind === 'tower') {
    const idx = cellIndex(drag.cell.col, drag.cell.row, state.cols);
    const isOnWall = state.grid[idx] === CELL.WALL;
    // Per owner spec: dropping a tower onto empty ground cancels silently
    if (!isOnWall) {
      hud.sync(null);
      return;
    }
    const res = placeTower(state, drag.cell.col, drag.cell.row, drag.towerType);
    if (res.ok) {
      sfx.towerPlace();
    } else {
      sfx.blockInvalid();
      hud.showToast(res.reason || '無法建造防禦塔', 'warn');
    }
  }

  hud.sync(null);
}

function boot({ preset = currentPreset, seed = Date.now() & 0xfffffff, screen = 'playing' } = {}) {
  if (diorama) diorama.dispose();
  if (timer) timer.dispose();
  activeDrag = null;
  exitConfirmOpen = false;
  currentPreset = preset === 'coop' ? 'coop' : 'solo';
  appScreen = screen;
  heldKeys.clear();

  state = createGameState({ preset: currentPreset, seed });

  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud-root');

  const actions = {
    startGame: (mode) => {
      const nextPreset = mode === 'coop' ? 'coop' : 'solo';
      boot({ preset: nextPreset, screen: 'playing' });
      if (nextPreset === 'coop') {
        hud.showToast('已進入合作地圖（16×18 · 60s 備戰）', 'info');
      }
    },
    returnToTitle: () => {
      boot({ preset: 'solo', screen: 'title' });
    },
    requestExit: () => {
      exitConfirmOpen = true;
      hud.setExitConfirmVisible(true);
    },
    cancelExit: () => {
      exitConfirmOpen = false;
      hud.setExitConfirmVisible(false);
    },
    confirmExit: () => {
      exitConfirmOpen = false;
      appScreen = 'closed';
      activeDrag = null;
      if (timer) {
        timer.dispose();
        timer = null;
      }
      if (diorama) {
        diorama.renderer.setAnimationLoop(null);
        diorama.dispose();
        diorama = null;
      }
      hud.setScreen('closed');
      try {
        window.close();
      } catch {}
    },
    reopenGame: () => {
      boot({ preset: 'solo', screen: 'title' });
    },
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
      if (activeDrag && activeDrag.kind === 'block' && activeDrag.cell) {
        diorama.setDragPreview({
          kind: 'block',
          handIndex: activeDrag.handIndex,
          cell: activeDrag.cell,
        });
      }
      hud.sync(diorama.currentPreview);
    },
    startCardDrag: (e, payload) => startCardDrag(e, payload),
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
    startWave: () => handleStartWave(false),
    restart: () => boot({ preset: currentPreset, screen: 'playing' }),
  };

  hud = new HudController(hudRoot, state, actions);
  hud.setScreen(appScreen);

  diorama = new DioramaRenderer(canvas, state, {
    getBlockPreview: (col, row, handIndex) => {
      if (typeof handIndex === 'number' && handIndex >= 0 && handIndex < state.hand.length) {
        state.selectedHandIndex = handIndex;
      }
      return previewSelectedBlock(state, col, row);
    },
    getTowerPreview: (col, row, towerType) =>
      canPlaceTower(state, col, row, towerType || state.selectedTowerType),
    onCellClick: (col, row) => handleCellClick(col, row),
    onEmptyClick: () => {
      if (state.selectedTowerId != null) actions.closeInspector();
    },
    onCancelSelection: () => {
      if (activeDrag) cancelActiveDrag();
      else if (state.selectedTowerId != null) actions.closeInspector();
      else if (hud.openTab) hud.setOpenTab(null);
    },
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
    if (appScreen === 'playing' && diorama.cameraMode === '2.5d') {
      const rotSpeed = 1.65;
      const pitchSpeed = 0.35;
      if (heldKeys.has('q')) diorama.rotateYaw(-rotSpeed * dt);
      if (heldKeys.has('e')) diorama.rotateYaw(rotSpeed * dt);
      if (heldKeys.has('w') || heldKeys.has('arrowup')) diorama.adjustElevation(pitchSpeed * dt);
      if (heldKeys.has('s') || heldKeys.has('arrowdown')) diorama.adjustElevation(-pitchSpeed * dt);
    }

    if (appScreen === 'playing') {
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
            // Smooth mechanical camera reset back to North 0° / 55° after defense ends
            diorama.resetToPrepDefault({ mechanical: true });
          } else if (ev.type === 'prep_started') {
            hud.showToast(`重新抽取 ${ev.cards} 件方塊（限時 ${Math.round(ev.timer)} 秒）`, 'info');
            diorama.resetToPrepDefault({ mechanical: true });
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
    }

    diorama.update(dt, timer.getElapsed());
  });
}

window.addEventListener('pointermove', handleDragMove);
window.addEventListener('pointerup', handleDragEnd);
window.addEventListener('pointercancel', handleDragEnd);

window.addEventListener('keydown', (e) => {
  if (!state || !diorama) return;
  const k = e.key.toLowerCase();

  if (appScreen !== 'playing') {
    if (k === 'escape' && exitConfirmOpen) {
      window.ddApp?.actions.cancelExit();
    }
    return;
  }

  heldKeys.add(k);

  if (state.phase === 'reward') {
    if (k === '1' || k === '2' || k === '3') {
      window.ddApp?.actions.pickReward(Number(k) - 1);
    }
    return;
  }

  if (k === 'escape') {
    if (activeDrag) cancelActiveDrag();
    else if (state.selectedTowerId != null) window.ddApp?.actions.closeInspector();
    else if (hud.openTab) hud.setOpenTab(null);
  } else if (k === 'r') {
    rotateSelection(state, 1);
    sfx.rotate();
    if (activeDrag && activeDrag.kind === 'block' && activeDrag.cell) {
      diorama.setDragPreview({
        kind: 'block',
        handIndex: activeDrag.handIndex,
        cell: activeDrag.cell,
      });
    }
    hud.sync(diorama.currentPreview);
  } else if (k === 'v') {
    diorama.toggleCameraMode();
    sfx.rotate();
    hud.updateCameraUI(diorama.getCameraState());
  } else if (k === 'b') {
    hud.toggleTab('block');
  } else if (k === 't') {
    hud.toggleTab('tower');
  } else if (e.code === 'Space') {
    e.preventDefault();
    handleStartWave(false);
  }
});

window.addEventListener('keyup', (e) => {
  heldKeys.delete(e.key.toLowerCase());
});
window.addEventListener('blur', () => {
  heldKeys.clear();
  if (activeDrag) cancelActiveDrag();
});

try {
  boot({ preset: 'solo', screen: 'title' });
} catch (err) {
  const banner = document.getElementById('error-banner');
  if (banner) {
    banner.hidden = false;
    banner.textContent = `渲染初始化失敗：${err?.message || err}`;
  }
  console.error(err);
}
