// Drop Defence v3.0 — M1.3 Outdoor Storybook entry point
import * as THREE from 'three';
import {
  createGameState,
  drainEvents,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  canPlaceTower,
  rotateSelection,
  selectHandCard,
  setTool,
  startNextWave,
  stepSimulation,
  toggleSpeed,
} from './core/sim.js';
import { DioramaRenderer } from './render/diorama.js';
import { HudController } from './ui/hud.js';
import { isMuted, setMuted, sfx } from './audio/sfx.js';

let state;
let diorama;
let hud;
let timer;
const heldKeys = new Set();

function handleActionAt(col, row) {
  if (state.tool === 'block') {
    const res = placeSelectedBlock(state, col, row);
    if (res.ok) {
      sfx.blockPlace();
      if (res.delta > 0) {
        hud.showToast(`路徑延長 +${res.delta} 格！（餘 ${res.remaining} 件）`, 'good');
      } else if (res.remaining === 0) {
        hud.showToast('本回合 3 件方塊已用完，可架塔或開波', 'info');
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
      selectHandCard(state, idx);
      diorama.syncPreview();
      hud.sync(diorama.currentPreview);
    },
    setTool: (tool) => {
      setTool(state, tool);
      diorama.clearSelection();
      hud.showConfirmButton(false);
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
    startWave: () => {
      const res = startNextWave(state);
      if (res.ok) {
        sfx.waveStart();
        diorama.syncPreview();
        const discardNote = res.discarded > 0 ? `（已銷毀 ${res.discarded} 件未用方塊）` : '';
        hud.showToast(`第 ${state.waveIndex + 1} 波來襲！共 ${res.totalEnemies} 隻怪物${discardNote}`, 'info');
      }
      hud.sync(diorama.currentPreview);
    },
    restart: () => boot(),
  };

  hud = new HudController(hudRoot, state, actions);

  diorama = new DioramaRenderer(canvas, state, {
    getBlockPreview: (col, row) => previewSelectedBlock(state, col, row),
    getTowerPreview: (col, row) => canPlaceTower(state, col, row, state.selectedTowerType),
    onCellClick: (col, row) => handleActionAt(col, row),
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
        else if (ev.type === 'prep_timeout') {
          sfx.waveStart();
          hud.showToast('備戰時間到！自動開波', 'warn');
        } else if (ev.type === 'wave_cleared') {
          sfx.waveClear();
          hud.showToast(`第 ${ev.wave} 波守住！+${ev.bonus}g`, 'good');
        } else if (ev.type === 'prep_started') {
          hud.showToast(`重新抽取 ${ev.cards} 件方塊（限時 ${Math.round(ev.timer)} 秒）`, 'info');
          diorama.syncPreview();
        }
      }
      hud.sync(diorama.currentPreview);
    } else if (state.phase === 'prep') {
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

  if (k === 'r') {
    rotateSelection(state, 1);
    sfx.rotate();
    diorama.syncPreview();
    hud.sync(diorama.currentPreview);
  } else if (k === 'v') {
    diorama.toggleCameraMode();
    sfx.rotate();
    hud.updateCameraUI(diorama.getCameraState());
  } else if (k === '1' || k === '2' || k === '3') {
    selectHandCard(state, Number(k) - 1);
    diorama.syncPreview();
    hud.sync(diorama.currentPreview);
  } else if (k === 't') {
    setTool(state, state.tool === 'tower' ? 'block' : 'tower');
    diorama.syncPreview();
    hud.sync(diorama.currentPreview);
  } else if (e.code === 'Space') {
    e.preventDefault();
    const res = startNextWave(state);
    if (res.ok) {
      sfx.waveStart();
      diorama.syncPreview();
      const discardNote = res.discarded > 0 ? `（已銷毀 ${res.discarded} 件未用方塊）` : '';
      hud.showToast(`第 ${state.waveIndex + 1} 波來襲！共 ${res.totalEnemies} 隻怪物${discardNote}`, 'info');
    }
    hud.sync(diorama.currentPreview);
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
