// Drop Defence v3.0 — M3 Host-Authoritative 2-Player Online Co-op + M2 Desktop/Mobile entry point
import * as THREE from 'three';
import { CELL, RUNES, TARGETING_LABELS } from './core/constants.js';
import { cellIndex } from './core/pathfinding.js';
import {
  applyCoopSnapshot,
  canPlaceTower,
  createGameState,
  cycleTowerTargeting,
  drainEvents,
  exportCoopSnapshot,
  getTowerAtCell,
  pickReward,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  rotateSelection,
  sellTower,
  setPlayerReady,
  socketRune,
  startNextWave,
  stepSimulation,
  syncLocalPlayerView,
  toggleSpeed,
  unsocketRune,
  upgradeTower,
} from './core/sim.js';
import {
  CoopClient,
  buildInviteUrl,
  generateRoomCode,
  getInviteRoomFromUrl,
  normalizeRoomCode,
} from './net/coopClient.js';
import { DioramaRenderer } from './render/diorama.js';
import { HudController } from './ui/hud.js';
import { isMuted, setMuted, sfx } from './audio/sfx.js';

let state;
let diorama;
let hud;
let timer;
let activeDrag = null;
let appScreen = 'title'; // 'title' | 'coop-lobby' | 'playing' | 'closed'
let currentPreset = 'solo';
let exitConfirmOpen = false;
let coopClient = null;
let netRole = null; // null | 'host' | 'join'
let lastRoomCode = '';
let syncTickAccum = 0;
let lastGhostSendAt = 0;
let matchEndSent = false;
const heldKeys = new Set();

function isOnlineCoop() {
  return !!coopClient && (netRole === 'host' || netRole === 'join');
}

function isOnlineHost() {
  return isOnlineCoop() && netRole === 'host';
}

function isOnlineGuest() {
  return isOnlineCoop() && netRole === 'join';
}

function hostPushSync({ full = false, events = [] } = {}) {
  if (!isOnlineHost() || !state) return;
  const snap = exportCoopSnapshot(state, { full });
  coopClient.sendSync(snap, events, full);
}

function handleStartWave(isTimeout = false) {
  if (activeDrag) cancelActiveDrag();

  // Online Guest toggles Ready status instead of starting waves directly
  if (isOnlineGuest()) {
    const nextReady = !state.players?.[1]?.ready;
    coopClient.sendReady(nextReady);
    coopClient.sendAction('toggle_ready', { ready: nextReady });
    if (state.players?.[1]) state.players[1].ready = nextReady;
    hud.showToast(nextReady ? '已通知房主準備好了！' : '已取消就緒', 'info');
    hud.sync(null);
    return;
  }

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
    if (isOnlineHost()) {
      hostPushSync({ full: true, events: [{ type: 'wave_started', wave: state.waveIndex + 1, isBossWave: !!res.isBossWave }] });
    }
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

function sendDragGhost(ghost, force = false) {
  if (!isOnlineCoop()) return;
  const now = performance.now();
  if (!force && now - lastGhostSendAt < 80) return;
  lastGhostSendAt = now;
  coopClient.sendGhost(ghost);
}

function cancelActiveDrag() {
  if (!activeDrag) return;
  activeDrag = null;
  diorama?.clearDragPreview();
  hud?.setDraggingUI(false, false);
  sendDragGhost({ active: false }, true);
  hud?.sync(null);
}

function startCardDrag(e, payload) {
  if (appScreen !== 'playing' || !state || !diorama || !hud) return;
  if (state.phase === 'reward' || state.phase === 'victory' || state.phase === 'defeat') return;
  if (payload.kind === 'block') {
    if (state.phase !== 'prep' || state.hand.length === 0) return;
    if (isOnlineCoop() && state.coopBlockTurnIndex !== (state.localPlayerIndex || 0)) {
      sfx.blockInvalid();
      hud.showToast('輪到隊友放置石牆！', 'warn');
      return;
    }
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
    sendDragGhost({ active: false });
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
    const ok =
      activeDrag.kind === 'block'
        ? !!diorama.currentPreview?.ok
        : !!diorama.previewTowerInfo?.ok;
    sendDragGhost({
      active: true,
      kind: activeDrag.kind,
      shapeId: activeDrag.shapeId || '',
      rotation: state.rotation || 0,
      towerType: activeDrag.towerType || '',
      col: cell.col,
      row: cell.row,
      ok,
    });
  } else {
    diorama.clearDragPreview();
    sendDragGhost({ active: false });
  }
}

function handleDragEnd(e) {
  if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
  const drag = activeDrag;
  activeDrag = null;
  diorama.clearDragPreview();
  hud.setDraggingUI(false, false);
  sendDragGhost({ active: false }, true);

  // Silent cancel on pointercancel, drop in cancel zone, no real drag move, or outside grid
  if (e.type === 'pointercancel' || drag.overCancel || !drag.moved || !drag.cell) {
    hud.sync(null);
    return;
  }

  if (drag.kind === 'block') {
    if (isOnlineGuest()) {
      coopClient.sendAction('place_block', {
        col: drag.cell.col,
        row: drag.cell.row,
        handIndex: drag.handIndex,
        rotation: state.rotation,
      });
      hud.sync(null);
      return;
    }

    state.selectedHandIndex = drag.handIndex;
    const res = placeSelectedBlock(state, drag.cell.col, drag.cell.row, {
      playerIndex: 0,
      enforceTurn: isOnlineHost(),
    });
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
      if (isOnlineHost()) {
        const evs = drainEvents(state);
        diorama.consumeEvents(evs);
        hostPushSync({ full: true, events: evs });
      }
    } else {
      sfx.blockInvalid();
      hud.showToast(res.reason || '無法放置石牆', 'warn');
    }
  } else if (drag.kind === 'tower') {
    const idx = cellIndex(drag.cell.col, drag.cell.row, state.cols);
    const isOnWall = state.grid[idx] === CELL.WALL;
    if (!isOnWall) {
      hud.sync(null);
      return;
    }

    if (isOnlineGuest()) {
      coopClient.sendAction('place_tower', {
        col: drag.cell.col,
        row: drag.cell.row,
        towerType: drag.towerType,
      });
      hud.sync(null);
      return;
    }

    const res = placeTower(state, drag.cell.col, drag.cell.row, drag.towerType, { playerIndex: 0 });
    if (res.ok) {
      sfx.towerPlace();
      if (isOnlineHost()) {
        const evs = drainEvents(state);
        diorama.consumeEvents(evs);
        hostPushSync({ full: true, events: evs });
      }
    } else {
      sfx.blockInvalid();
      hud.showToast(res.reason || '無法建造防禦塔', 'warn');
    }
  }

  hud.sync(null);
}

function handleRemoteGuestAction(msg) {
  if (!isOnlineHost() || !state || !msg || typeof msg.action !== 'string') return;
  const p = msg.payload || {};
  let res = { ok: false, reason: '無效操作' };

  switch (msg.action) {
    case 'request_sync':
      hostPushSync({ full: true });
      return;
    case 'place_block':
      res = placeSelectedBlock(state, Number(p.col), Number(p.row), {
        playerIndex: 1,
        handIndex: typeof p.handIndex === 'number' ? p.handIndex : null,
        rotation: typeof p.rotation === 'number' ? p.rotation : null,
        enforceTurn: true,
      });
      if (res.ok) sfx.blockPlace();
      break;
    case 'place_tower':
      res = placeTower(state, Number(p.col), Number(p.row), String(p.towerType || 'arrow'), { playerIndex: 1 });
      if (res.ok) sfx.towerPlace();
      break;
    case 'upgrade_tower':
      res = upgradeTower(state, Number(p.towerId), { playerIndex: 1 });
      if (res.ok) sfx.upgrade();
      break;
    case 'sell_tower':
      res = sellTower(state, Number(p.towerId), { playerIndex: 1 });
      if (res.ok) sfx.sell();
      break;
    case 'cycle_targeting':
      res = cycleTowerTargeting(state, Number(p.towerId), null, { playerIndex: 1 });
      break;
    case 'socket_rune':
      res = socketRune(state, Number(p.towerId), Number(p.runeUid), { playerIndex: 1 });
      if (res.ok) sfx.runeSocket();
      break;
    case 'unsocket_rune':
      res = unsocketRune(state, Number(p.towerId), { playerIndex: 1 });
      break;
    case 'pick_reward':
      res = pickReward(state, Number(p.choiceIndex), { playerIndex: 1 });
      if (res.ok && !res.waitingPeer) {
        diorama.resetToPrepDefault({ mechanical: true });
      }
      break;
    case 'toggle_ready':
      res = setPlayerReady(state, 1, !!p.ready);
      break;
    default:
      break;
  }

  if (res.ok) {
    const evs = drainEvents(state);
    diorama.consumeEvents(evs);
    hostPushSync({ full: true, events: evs });
    hud.sync(diorama.currentPreview);
  } else {
    coopClient.sendAction('error', { reason: res.reason || '操作失敗' });
  }
}

function handleRemoteEventsForGuest(events) {
  if (!Array.isArray(events) || events.length === 0) return;
  diorama?.consumeEvents(events);
  for (const ev of events) {
    if (ev.type === 'block_placed') sfx.blockPlace();
    else if (ev.type === 'tower_placed') sfx.towerPlace();
    else if (ev.type === 'tower_upgraded') sfx.upgrade();
    else if (ev.type === 'tower_sold') sfx.sell();
    else if (ev.type === 'tower_rune_changed') sfx.runeSocket();
    else if (ev.type === 'enemy_killed') sfx.kill();
    else if (ev.type === 'core_hit') sfx.coreHit();
    else if (ev.type === 'splash_hit' && ev.kind === 'mortar') sfx.mortarBoom();
    else if (ev.type === 'wave_started') {
      if (ev.isBossWave) sfx.bossAlert();
      else sfx.waveStart();
      if (hud.openTab) hud.setOpenTab(null);
      hud.showToast(`第 ${ev.wave} 波來襲！`, ev.isBossWave ? 'warn' : 'info');
    } else if (ev.type === 'wave_cleared') {
      sfx.waveClear();
      hud.showToast(`第 ${ev.wave} 波守住！+${ev.bonus}g`, 'good');
      diorama.resetToPrepDefault({ mechanical: true });
    } else if (ev.type === 'prep_started') {
      hud.showToast(`重新抽取 ${ev.cards} 件方塊（限時 ${Math.round(ev.timer)} 秒）`, 'info');
      diorama.resetToPrepDefault({ mechanical: true });
    }
  }
}

function ensureCoopClient() {
  if (coopClient) return coopClient;
  coopClient = new CoopClient({
    onStatus: (text) => {
      if (appScreen === 'coop-lobby') {
        hud.setLobbyState({ status: text, isError: false });
      }
    },
    onRtt: (ms) => {
      hud.setNetMeta({ rttMs: ms });
    },
    onReady: (msg) => {
      netRole = msg.role;
      lastRoomCode = msg.code;
      if (appScreen === 'coop-lobby') {
        hud.setLobbyState({
          code: msg.code,
          status: msg.role === 'host' ? `房間 ${msg.code} 已建立，等待隊友加入…` : '已連線，等待遊戲開始…',
          isError: false,
        });
      }
    },
    onWaitingHost: () => {
      hud.setLobbyState({ status: '房主暫時離開中，等待房主返回…', isError: false });
    },
    onStart: (msg) => {
      netRole = msg.role;
      matchEndSent = false;
      boot({
        preset: 'coop',
        seed: msg.seed,
        screen: 'playing',
        localPlayerIndex: msg.role === 'join' ? 1 : 0,
        online: true,
      });
      hud.setNetMeta({
        online: true,
        role: msg.role,
        peerDisconnected: false,
        rematchRequested: false,
      });
      hud.showToast(
        msg.role === 'host' ? '隊友已加入！你是 P1 房主' : '已加入房間！你是 P2 隊友',
        'good'
      );
      if (msg.role === 'host') {
        hostPushSync({ full: true });
      }
    },
    onResumed: (msg) => {
      if (msg.role === 'host') {
        hud.setNetMeta({ peerDisconnected: false });
        hostPushSync({ full: true });
      } else {
        coopClient.sendAction('request_sync');
        hud.showToast('已重新連線至房間！', 'good');
      }
    },
    onPeerReconnecting: () => {
      hud.setNetMeta({ peerDisconnected: true });
    },
    onPeerReconnected: () => {
      hud.setNetMeta({ peerDisconnected: false });
      hud.showToast('隊友已重新連線！', 'good');
      if (isOnlineHost()) {
        hostPushSync({ full: true });
      }
    },
    onPeerDisconnected: (msg) => {
      hud.setNetMeta({ peerDisconnected: false });
      hud.showToast(msg.reason || '隊友斷線超時', 'warn');
    },
    onError: (msg) => {
      if (appScreen === 'coop-lobby') {
        hud.setLobbyState({ status: msg.message || '連線錯誤', isError: true });
      } else {
        hud.showToast(msg.message || '連線錯誤', 'warn');
      }
    },
    onAction: (msg) => {
      if (isOnlineHost()) {
        handleRemoteGuestAction(msg);
      } else if (isOnlineGuest() && msg.action === 'error') {
        sfx.blockInvalid();
        hud.showToast(msg.payload?.reason || '操作失敗', 'warn');
      }
    },
    onSync: (msg) => {
      if (!isOnlineGuest() || !state || !diorama) return;
      const changes = applyCoopSnapshot(state, msg.snap, 1);
      diorama.syncFromSnapshot(changes);
      handleRemoteEventsForGuest(msg.events);
      hud.sync(null);
    },
    onGhost: (msg) => {
      diorama?.setPeerGhost(msg);
    },
    onPeerReady: (msg) => {
      if (isOnlineHost() && state.players?.[1]) {
        state.players[1].ready = !!msg.ready;
        hud.showToast(msg.ready ? '隊友已準備好開始下一波！' : '隊友取消就緒', 'info');
        hostPushSync({ full: true });
        hud.sync(null);
      }
    },
    onMatchEnd: (msg) => {
      if (isOnlineGuest() && state) {
        state.phase = msg.outcome === 'victory' ? 'victory' : 'defeat';
        hud.sync(null);
      }
    },
    onRematchRequest: () => {
      hud.showToast('隊友請求再戰一局！點擊「再戰一局」即可開始', 'info');
    },
    onOpponentLeft: () => {
      hud.setNetMeta({ peerDisconnected: false });
      hud.showToast('隊友已離開房間', 'warn');
    },
  });
  return coopClient;
}

function disconnectCoop() {
  if (coopClient) {
    coopClient.leave();
  }
  netRole = null;
  matchEndSent = false;
  hud?.setNetMeta({
    online: false,
    role: null,
    rttMs: null,
    peerDisconnected: false,
    rematchRequested: false,
  });
}

function fallbackCopyText(text, okMsg) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) {
      hud.showToast(okMsg, 'good');
      return;
    }
  } catch {}
  hud.showToast(`請手動複製：${text}`, 'info', 2500);
}

function copyText(text, okMsg) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => hud.showToast(okMsg, 'good'),
      () => fallbackCopyText(text, okMsg)
    );
  } else {
    fallbackCopyText(text, okMsg);
  }
}

function boot({
  preset = currentPreset,
  seed = Date.now() & 0xfffffff,
  screen = 'playing',
  localPlayerIndex = 0,
  online = false,
} = {}) {
  if (diorama) diorama.dispose();
  if (timer) timer.dispose();
  activeDrag = null;
  exitConfirmOpen = false;
  currentPreset = preset === 'coop' ? 'coop' : 'solo';
  appScreen = screen;
  syncTickAccum = 0;
  matchEndSent = false;
  heldKeys.clear();

  state = createGameState({ preset: currentPreset, seed });
  if (currentPreset === 'coop') {
    syncLocalPlayerView(state, localPlayerIndex);
  }

  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud-root');

  const actions = {
    startGame: (mode) => {
      disconnectCoop();
      const nextPreset = mode === 'coop' ? 'coop' : 'solo';
      boot({ preset: nextPreset, screen: 'playing' });
      if (nextPreset === 'coop') {
        hud.showToast('已進入單機合作地圖（16×18 · 60s 備戰）', 'info');
      }
    },
    openCoopLobby: () => {
      appScreen = 'coop-lobby';
      hud.setScreen('coop-lobby');
      hud.setLobbyTab('host');
      if (!lastRoomCode) lastRoomCode = generateRoomCode();
      hud.setLobbyState({
        code: lastRoomCode,
        status: '點擊「建立 / 重新開房」取得連線，或切換至「加入房間」',
        isError: false,
      });
    },
    closeCoopLobby: () => {
      disconnectCoop();
      appScreen = 'title';
      hud.setScreen('title');
    },
    createCoopRoom: () => {
      lastRoomCode = generateRoomCode();
      hud.setLobbyState({ code: lastRoomCode, status: `正在建立房間 ${lastRoomCode}…`, isError: false });
      const client = ensureCoopClient();
      client.connect({ code: lastRoomCode, role: 'host' });
    },
    joinCoopRoom: (rawCode) => {
      const clean = normalizeRoomCode(rawCode);
      if (clean.length !== 4) {
        hud.setLobbyState({ status: '請輸入 4 位數字房碼', isError: true });
        return;
      }
      lastRoomCode = clean;
      hud.setLobbyState({ status: `正在加入房間 ${clean}…`, isError: false });
      const client = ensureCoopClient();
      client.connect({ code: clean, role: 'join' });
    },
    copyRoomCode: () => {
      if (!lastRoomCode) return;
      copyText(lastRoomCode, `已複製房碼：${lastRoomCode}`);
    },
    copyInviteLink: () => {
      if (!lastRoomCode) return;
      const url = buildInviteUrl(lastRoomCode);
      copyText(url, '已複製邀請連結！用手機打開即可加入');
    },
    returnToTitle: () => {
      disconnectCoop();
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
      disconnectCoop();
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
        sendDragGhost({
          active: true,
          kind: 'block',
          shapeId: activeDrag.shapeId || '',
          rotation: state.rotation,
          col: activeDrag.cell.col,
          row: activeDrag.cell.row,
          ok: !!diorama.currentPreview?.ok,
        }, true);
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
      if (isOnlineGuest()) {
        coopClient.sendAction('upgrade_tower', { towerId: state.selectedTowerId });
        return;
      }
      const res = upgradeTower(state, state.selectedTowerId, { playerIndex: 0 });
      if (res.ok) {
        sfx.upgrade();
        hud.showToast(`升級至 Lv.${res.tower.level}（-${res.cost}g）`, 'good');
        if (isOnlineHost()) {
          const evs = drainEvents(state);
          diorama.consumeEvents(evs);
          hostPushSync({ full: true, events: evs });
        }
      } else {
        sfx.blockInvalid();
        hud.showToast(res.reason || '無法升級', 'warn');
      }
      hud.sync(null);
    },
    sellSelectedTower: () => {
      if (state.selectedTowerId == null) return;
      if (isOnlineGuest()) {
        coopClient.sendAction('sell_tower', { towerId: state.selectedTowerId });
        return;
      }
      const res = sellTower(state, state.selectedTowerId, { playerIndex: 0 });
      if (res.ok) {
        sfx.sell();
        const runeNote = res.returnedRune ? `（已返還 ${RUNES[res.returnedRune.runeId]?.name || '符文'}）` : '';
        hud.showToast(`已出售防禦塔 +${res.refund}g${runeNote}`, 'info');
        diorama.syncPreview();
        if (isOnlineHost()) {
          const evs = drainEvents(state);
          diorama.consumeEvents(evs);
          hostPushSync({ full: true, events: evs });
        }
      } else {
        sfx.blockInvalid();
        hud.showToast(res.reason || '無法出售', 'warn');
      }
      hud.sync(null);
    },
    cycleSelectedTargeting: () => {
      if (state.selectedTowerId == null) return;
      if (isOnlineGuest()) {
        coopClient.sendAction('cycle_targeting', { towerId: state.selectedTowerId });
        return;
      }
      const res = cycleTowerTargeting(state, state.selectedTowerId, null, { playerIndex: 0 });
      if (res.ok) {
        sfx.rotate();
        hud.showToast(`目標模式：${TARGETING_LABELS[res.targeting]}`, 'info');
        if (isOnlineHost()) hostPushSync({ full: true });
      }
      hud.sync(null);
    },
    socketSelectedRune: (runeUid) => {
      if (state.selectedTowerId == null) return;
      if (isOnlineGuest()) {
        coopClient.sendAction('socket_rune', { towerId: state.selectedTowerId, runeUid });
        return;
      }
      const res = socketRune(state, state.selectedTowerId, runeUid, { playerIndex: 0 });
      if (res.ok) {
        sfx.runeSocket();
        hud.showToast(`已鑲嵌 ${RUNES[res.rune.runeId]?.name || '符文'}`, 'good');
        if (isOnlineHost()) {
          const evs = drainEvents(state);
          diorama.consumeEvents(evs);
          hostPushSync({ full: true, events: evs });
        }
      } else {
        sfx.blockInvalid();
        hud.showToast(res.reason || '無法鑲嵌', 'warn');
      }
      hud.sync(null);
    },
    unsocketSelectedRune: () => {
      if (state.selectedTowerId == null) return;
      if (isOnlineGuest()) {
        coopClient.sendAction('unsocket_rune', { towerId: state.selectedTowerId });
        return;
      }
      const res = unsocketRune(state, state.selectedTowerId, { playerIndex: 0 });
      if (res.ok) {
        sfx.rotate();
        hud.showToast(`已卸下 ${RUNES[res.rune.runeId]?.name || '符文'}`, 'info');
        if (isOnlineHost()) {
          const evs = drainEvents(state);
          diorama.consumeEvents(evs);
          hostPushSync({ full: true, events: evs });
        }
      }
      hud.sync(null);
    },
    pickReward: (idx) => {
      if (isOnlineGuest()) {
        coopClient.sendAction('pick_reward', { choiceIndex: idx });
        sfx.rewardPick();
        hud.showToast('已送出獎勵選擇…', 'info');
        return;
      }
      const res = pickReward(state, idx, { playerIndex: 0 });
      if (res.ok) {
        sfx.rewardPick();
        hud.showToast(
          res.waitingPeer ? `已選擇：${res.reward.title}，等待隊友…` : `獲得獎勵：${res.reward.title}！`,
          'good'
        );
        if (!res.waitingPeer) diorama.resetToPrepDefault({ mechanical: true });
        diorama.syncPreview();
        if (isOnlineHost()) {
          const evs = drainEvents(state);
          hostPushSync({ full: true, events: evs });
        }
      }
      hud.sync(null);
    },
    toggleSpeed: () => {
      if (isOnlineGuest()) {
        hud.showToast('合作模式由房主控制倍速', 'info');
        return;
      }
      toggleSpeed(state);
      if (isOnlineHost()) hostPushSync({ full: false });
      hud.sync(diorama.currentPreview);
    },
    toggleMute: () => {
      const next = !isMuted();
      setMuted(next);
      hud.setMuteIcon(next);
    },
    startWave: () => handleStartWave(false),
    restart: () => {
      if (isOnlineCoop()) {
        coopClient.requestRematch();
        hud.setNetMeta({ rematchRequested: true });
        hud.showToast('已送出再戰請求，等待隊友同意…', 'info');
        return;
      }
      boot({ preset: currentPreset, screen: 'playing' });
    },
  };

  hud = new HudController(hudRoot, state, actions);
  if (online) {
    hud.setNetMeta({ online: true, role: netRole });
  }
  hud.setScreen(appScreen);

  diorama = new DioramaRenderer(canvas, state, {
    getBlockPreview: (col, row, handIndex) => {
      if (typeof handIndex === 'number' && handIndex >= 0 && handIndex < state.hand.length) {
        state.selectedHandIndex = handIndex;
      }
      return previewSelectedBlock(state, col, row);
    },
    getTowerPreview: (col, row, towerType) =>
      canPlaceTower(state, col, row, towerType || state.selectedTowerType, {
        playerIndex: state.localPlayerIndex || 0,
      }),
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
  diorama.setRemoteClient(online && localPlayerIndex === 1);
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

    if (appScreen === 'playing' && !isOnlineGuest()) {
      stepSimulation(state, dt);
      const events = drainEvents(state);
      if (events.length > 0) {
        diorama.consumeEvents(events);
        let needFullSync = false;
        for (const ev of events) {
          if (ev.type === 'tower_shot') sfx.shot();
          else if (ev.type === 'enemy_killed') sfx.kill();
          else if (ev.type === 'core_hit') sfx.coreHit();
          else if (ev.type === 'splash_hit' && ev.kind === 'mortar') sfx.mortarBoom();
          else if (ev.type === 'prep_timeout') {
            sfx.waveStart();
            hud.showToast('備戰時間到！自動進入下一波', 'warn');
            needFullSync = true;
          } else if (ev.type === 'wave_cleared') {
            sfx.waveClear();
            hud.showToast(`第 ${ev.wave} 波守住！+${ev.bonus}g`, 'good');
            diorama.resetToPrepDefault({ mechanical: true });
            needFullSync = true;
          } else if (ev.type === 'prep_started') {
            hud.showToast(`重新抽取 ${ev.cards} 件方塊（限時 ${Math.round(ev.timer)} 秒）`, 'info');
            diorama.resetToPrepDefault({ mechanical: true });
            diorama.syncPreview();
            needFullSync = true;
          } else if (ev.type === 'victory' || ev.type === 'defeat') {
            needFullSync = true;
            if (isOnlineHost() && !matchEndSent) {
              matchEndSent = true;
              coopClient.sendMatchEnd(ev.type);
            }
          }
        }
        if (isOnlineHost()) {
          const transient = events.filter((ev) => ev.type !== 'tower_shot' && ev.type !== 'enemy_hit');
          if (needFullSync || transient.length > 0) {
            hostPushSync({ full: needFullSync, events: transient });
          }
        }
        hud.sync(diorama.currentPreview);
      } else if (state.phase === 'prep' || state.phase === 'reward') {
        hud.syncTimerOnly();
      }

      if (isOnlineHost()) {
        syncTickAccum += dt;
        const interval = state.phase === 'combat' ? 0.1 : 0.5;
        if (syncTickAccum >= interval) {
          syncTickAccum = 0;
          hostPushSync({ full: false });
        }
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

  if (appScreen === 'coop-lobby') {
    if (k === 'escape') window.ddApp?.actions.closeCoopLobby();
    return;
  }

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
      sendDragGhost({
        active: true,
        kind: 'block',
        shapeId: activeDrag.shapeId || '',
        rotation: state.rotation,
        col: activeDrag.cell.col,
        row: activeDrag.cell.row,
        ok: !!diorama.currentPreview?.ok,
      }, true);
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
  const inviteCode = getInviteRoomFromUrl();
  if (inviteCode) {
    lastRoomCode = inviteCode;
    appScreen = 'coop-lobby';
    hud.setScreen('coop-lobby');
    hud.setLobbyTab('join');
    hud.setLobbyState({ inputValue: inviteCode, status: `偵測到邀請房碼 ${inviteCode}，正在加入…`, isError: false });
    const client = ensureCoopClient();
    client.connect({ code: inviteCode, role: 'join' });
  }
} catch (err) {
  const banner = document.getElementById('error-banner');
  if (banner) {
    banner.hidden = false;
    banner.textContent = `渲染初始化失敗：${err?.message || err}`;
  }
  console.error(err);
}
