// Drop Defence v3.0 — M1 Greybox entry point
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

function handleActionAt(col, row) {
  if (state.tool === 'block') {
    const res = placeSelectedBlock(state, col, row);
    if (res.ok) {
      sfx.blockPlace();
      if (res.delta > 0) hud.showToast(`路徑延長 +${res.delta} 格！`, 'good');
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
  if (diorama) {
    diorama.dispose();
  }
  if (timer) {
    timer.dispose();
  }

  state = createGameState({ preset: 'solo', seed });

  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud-root');

  const actions = {
    rotateCamera: (dir) => {
      diorama.rotateCamera(dir);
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
        hud.showToast(`第 ${state.waveIndex + 1} 波來襲！`, 'info');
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
  });

  // Expose live app reference for debugging & smoke checks
  window.ddApp = { state, diorama, actions };

  // r183+ THREE.Timer (call update() with no arg when connected to document)
  timer = new THREE.Timer();
  timer.connect(document);

  let hudAccum = 0;
  diorama.renderer.setAnimationLoop(() => {
    timer.update();
    const dt = Math.min(Math.max(timer.getDelta(), 0), 0.1);

    stepSimulation(state, dt);
    const events = drainEvents(state);
    if (events.length > 0) {
      diorama.consumeEvents(events);
      for (const ev of events) {
        if (ev.type === 'tower_shot') sfx.shot();
        else if (ev.type === 'enemy_killed') sfx.kill();
        else if (ev.type === 'core_hit') sfx.coreHit();
        else if (ev.type === 'wave_cleared') {
          sfx.waveClear();
          hud.showToast(`第 ${ev.wave} 波守住！+${ev.bonus}g`, 'good');
        }
      }
      hud.sync(diorama.currentPreview);
    }

    hudAccum += dt;
    if (hudAccum >= 0.25) {
      hudAccum = 0;
      if (state.phase === 'combat') hud.sync(diorama.currentPreview);
    }

    diorama.update(dt, timer.getElapsed());
  });
}

window.addEventListener('keydown', (e) => {
  if (!state || !diorama) return;
  const k = e.key.toLowerCase();
  if (k === 'r') {
    rotateSelection(state, 1);
    sfx.rotate();
    diorama.syncPreview();
    hud.sync(diorama.currentPreview);
  } else if (k === 'q') {
    diorama.rotateCamera(-1);
    sfx.rotate();
  } else if (k === 'e') {
    diorama.rotateCamera(1);
    sfx.rotate();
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
    if (res.ok) sfx.waveStart();
    hud.sync(diorama.currentPreview);
  }
});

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
