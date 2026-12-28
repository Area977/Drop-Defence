// Drop Defence v3.0 — Headless deterministic core simulation (M2 Towers, Runes, 12 Waves)
import {
  CELL,
  COOP_BOUNTY_SHARE,
  COOP_CLEAR_BONUS_SHARE,
  ENEMIES,
  MAP_PRESETS,
  MAX_TOWER_LEVEL,
  PREP_CARDS_PER_ROUND,
  PREP_TIMER_COOP_SEC,
  PREP_TIMER_SOLO_SEC,
  REWARD_POOL,
  RUNES,
  SELL_REFUND_RATE,
  TARGETING_MODES,
  TETROMINOES,
  TETROMINO_KEYS,
  TOWER_LEVEL_STATS,
  TOWERS,
  UPGRADE_COST_MULT,
  WAVE_ARMOR_GROWTH,
  WAVE_HP_GROWTH,
  WAVE_SPEED_GROWTH,
  WAVES,
  rotateOffsets,
} from './constants.js';
import {
  cellIndex,
  computeDistanceField,
  computeSpawnPaths,
  sumSpawnDistances,
  tracePath,
  validateBlockPlacement,
} from './pathfinding.js';

export function createRng(seed = 123456) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getWaveTotalEnemies(wave) {
  if (!wave || !Array.isArray(wave.groups)) return 0;
  return wave.groups.reduce((sum, g) => sum + (g.count || 0), 0);
}

export function getWaveEnemyCounts(state) {
  if (state.phase === 'prep' || state.phase === 'reward') {
    const wave = state.waves[state.waveIndex];
    const total = getWaveTotalEnemies(wave);
    return { remaining: total, total };
  }
  return {
    remaining: state.enemies.length + state.spawnQueue.length,
    total: state.waveTotalEnemies,
  };
}

export function getNextWaveSummary(state) {
  const wave = state.waves[state.waveIndex];
  if (!wave) return null;
  const groups = wave.groups.map((g) => {
    const def = ENEMIES[g.type] || { name: g.type, icon: '👾', isBoss: false };
    return {
      type: g.type,
      name: def.name,
      icon: def.icon || '👾',
      count: g.count,
      isBoss: !!def.isBoss,
    };
  });
  return {
    waveNumber: state.waveIndex + 1,
    totalWaves: state.waves.length,
    groups,
    introType: wave.intro || null,
    introDef: wave.intro ? ENEMIES[wave.intro] || null : null,
    isBossWave: !!wave.isBossWave,
  };
}

export function getActiveBoss(state) {
  for (const e of state.enemies) {
    if (!e.dead && !e.reachedCore && e.isBoss) {
      return e;
    }
  }
  return null;
}

function drawCardId(rng) {
  const idx = Math.floor(rng() * TETROMINO_KEYS.length);
  return TETROMINO_KEYS[Math.min(idx, TETROMINO_KEYS.length - 1)];
}

export function drawPrepHand(state, count = PREP_CARDS_PER_ROUND) {
  const cards = [];
  for (let i = 0; i < count; i++) {
    cards.push({
      uid: state.nextCardUid++,
      shapeId: drawCardId(state.rng),
    });
  }
  // Avoid drawing 3 identical shapes in one round while staying deterministic
  if (cards.length >= 3 && cards.every((c) => c.shapeId === cards[0].shapeId)) {
    const alt = drawCardId(state.rng);
    cards[cards.length - 1].shapeId =
      alt === cards[0].shapeId
        ? TETROMINO_KEYS[(TETROMINO_KEYS.indexOf(alt) + 1) % TETROMINO_KEYS.length]
        : alt;
  }
  state.hand = cards;
  state.selectedHandIndex = 0;
  state.blocksPlacedThisRound = 0;
  return cards;
}

function createPlayerSlot(index, startingGold) {
  return {
    index,
    gold: startingGold,
    runeInventory: [],
    pendingRewards: [],
    acquiredRewards: [],
    modifiers: {
      damageMult: 1,
      fireRateMult: 1,
      rangeBonus: 0,
      splashMult: 1,
      slowBonus: 0,
      slowDurationBonus: 0,
    },
    ready: false,
  };
}

export function getPlayer(state, playerIndex = state.localPlayerIndex || 0) {
  if (state.mode !== 'coop' || !Array.isArray(state.players)) {
    return state;
  }
  return state.players[playerIndex === 1 ? 1 : 0] || state.players[0];
}

export function syncLocalPlayerView(state, localPlayerIndex = state.localPlayerIndex || 0) {
  if (state.mode !== 'coop' || !Array.isArray(state.players)) return;
  const idx = localPlayerIndex === 1 ? 1 : 0;
  state.localPlayerIndex = idx;
  const p = state.players[idx];
  state.gold = p.gold;
  state.runeInventory = p.runeInventory;
  state.pendingRewards = p.pendingRewards;
  state.acquiredRewards = p.acquiredRewards;
  state.modifiers = p.modifiers;
}

export function setPlayerReady(state, playerIndex, ready) {
  if (state.mode !== 'coop' || !Array.isArray(state.players)) {
    return { ok: false, bothReady: false };
  }
  const p = getPlayer(state, playerIndex);
  p.ready = !!ready;
  const bothReady = !!state.players[0].ready && !!state.players[1].ready;
  state.events.push({ type: 'player_ready_changed', playerIndex: p.index, ready: p.ready });
  return { ok: true, ready: p.ready, bothReady };
}

export function createGameState({ preset = 'solo', mode = null, seed = 20261226 } = {}) {
  const cfg = MAP_PRESETS[preset] || MAP_PRESETS.solo;
  const effectiveMode = mode || (preset === 'coop' ? 'coop' : 'solo');
  const prepTimeLimit = effectiveMode === 'coop' ? PREP_TIMER_COOP_SEC : PREP_TIMER_SOLO_SEC;

  const { cols, rows, coreOrigin, spawns, obstacles, startingGold, startingHp } = cfg;
  const grid = new Uint8Array(cols * rows);
  const obstacleKindGrid = new Array(cols * rows).fill(null);
  const towerGrid = new Int32Array(cols * rows); // -1 = none, else tower.id
  towerGrid.fill(-1);

  const coreCells = [
    { col: coreOrigin.col, row: coreOrigin.row },
    { col: coreOrigin.col + 1, row: coreOrigin.row },
    { col: coreOrigin.col, row: coreOrigin.row + 1 },
    { col: coreOrigin.col + 1, row: coreOrigin.row + 1 },
  ];

  for (const c of coreCells) {
    grid[cellIndex(c.col, c.row, cols)] = CELL.CORE;
  }
  for (const s of spawns) {
    grid[cellIndex(s.col, s.row, cols)] = CELL.SPAWN;
  }
  for (const o of obstacles) {
    const idx = cellIndex(o.col, o.row, cols);
    grid[idx] = CELL.OBSTACLE;
    obstacleKindGrid[idx] = o.kind || 'rock';
  }

  const rng = createRng(seed);
  const distanceField = computeDistanceField(grid, cols, rows, coreCells);
  const spawnPaths = computeSpawnPaths(spawns, distanceField, cols, rows);

  const state = {
    preset,
    mode: effectiveMode,
    seed,
    rng,
    cols,
    rows,
    grid,
    wallShapeMap: {},
    obstacles: obstacles.map((o) => ({ ...o })),
    obstacleKindGrid,
    towerGrid,
    coreCells,
    spawns: spawns.map((s) => ({ ...s })),
    distanceField,
    spawnPaths,
    totalPathLength: sumSpawnDistances(spawns, distanceField, cols),

    phase: 'prep', // 'prep' | 'combat' | 'reward' | 'victory' | 'defeat'
    waveIndex: 0, // 0-based index into WAVES
    waves: WAVES,
    waveTotalEnemies: getWaveTotalEnemies(WAVES[0]),
    gold: startingGold,
    coreHp: startingHp,
    maxCoreHp: startingHp,
    speed: 1,
    elapsed: 0,

    prepTimeLimit,
    prepTimeRemaining: prepTimeLimit,
    blocksPerRound: PREP_CARDS_PER_ROUND,
    blocksPlacedThisRound: 0,
    nextRoundExtraBlocks: 0,
    coopBlockTurnIndex: 0,
    localPlayerIndex: 0,
    players: [createPlayerSlot(0, startingGold), createPlayerSlot(1, startingGold)],

    hand: [],
    nextCardUid: 1,
    selectedHandIndex: 0,
    rotation: 0, // 0..3
    tool: 'none', // 'none' | 'block' | 'tower'
    selectedTowerType: 'arrow',
    selectedTowerId: null,

    runeInventory: [],
    nextRuneUid: 1,
    pendingRewards: [],
    acquiredRewards: [],
    modifiers: {
      damageMult: 1,
      fireRateMult: 1,
      rangeBonus: 0,
      splashMult: 1,
      slowBonus: 0,
      slowDurationBonus: 0,
    },

    spawnQueue: [],
    spawnRoundRobin: 0,
    nextEntityId: 1,
    enemies: [],
    towers: [],
    projectiles: [],
    events: [],
  };

  drawPrepHand(state, PREP_CARDS_PER_ROUND);
  syncLocalPlayerView(state, 0);
  return state;
}

export function getSelectedCard(state) {
  return state.hand[state.selectedHandIndex] || state.hand[0] || null;
}

export function getShapeWorldCells(shapeId, rotation, anchorCol, anchorRow) {
  const def = TETROMINOES[shapeId];
  if (!def) return [];
  const offsets = rotateOffsets(def.cells, rotation);
  return offsets.map(([dx, dy]) => ({ col: anchorCol + dx, row: anchorRow + dy }));
}

export function previewSelectedBlock(state, anchorCol, anchorRow) {
  if (state.phase !== 'prep') {
    return {
      ok: false,
      reason: state.phase === 'reward' ? '請先選擇波次獎勵' : '戰鬥中無法投放方塊，守完本波後重抽 3 件',
      cells: [],
      prevDist: state.totalPathLength,
      nextDist: state.totalPathLength,
      delta: 0,
      paths: null,
    };
  }
  const card = getSelectedCard(state);
  if (!card) {
    return {
      ok: false,
      reason: '本回合方塊已用完',
      cells: [],
      prevDist: state.totalPathLength,
      nextDist: state.totalPathLength,
      delta: 0,
      paths: null,
    };
  }
  const cells = getShapeWorldCells(card.shapeId, state.rotation, anchorCol, anchorRow);
  const check = validateBlockPlacement(state, cells);
  return { ...check, cells, shapeId: card.shapeId, color: TETROMINOES[card.shapeId].color };
}

export function rotateSelection(state, delta = 1) {
  state.rotation = (((state.rotation + delta) % 4) + 4) % 4;
}

export function selectHandCard(state, index, { toggle = false } = {}) {
  if (index >= 0 && index < state.hand.length) {
    if (toggle && state.tool === 'block' && state.selectedHandIndex === index) {
      state.tool = 'none';
      return;
    }
    state.selectedHandIndex = index;
    state.tool = 'block';
    state.selectedTowerId = null;
  }
}

export function clearTool(state) {
  state.tool = 'none';
}

export function setTool(state, tool) {
  if (tool === 'tower') {
    state.tool = 'tower';
    state.selectedTowerId = null;
  } else if (tool === 'block') {
    state.tool = 'block';
    state.selectedTowerId = null;
  } else {
    state.tool = 'none';
  }
}

export function setSelectedTowerType(state, towerType, { toggle = false } = {}) {
  if (TOWERS[towerType]) {
    if (toggle && state.tool === 'tower' && state.selectedTowerType === towerType) {
      state.tool = 'none';
      return;
    }
    state.selectedTowerType = towerType;
    state.tool = 'tower';
    state.selectedTowerId = null;
  }
}

export function placeSelectedBlock(
  state,
  anchorCol,
  anchorRow,
  { playerIndex = null, handIndex = null, rotation = null, enforceTurn = false } = {}
) {
  if (state.phase === 'victory' || state.phase === 'defeat') {
    return { ok: false, reason: '遊戲已結束' };
  }
  if (state.phase === 'reward') {
    return { ok: false, reason: '請先選擇波次獎勵' };
  }
  if (state.phase !== 'prep') {
    return { ok: false, reason: '戰鬥中無法投放方塊，守完本波後重抽 3 件' };
  }
  if (state.hand.length === 0) {
    return { ok: false, reason: '本回合 3 件方塊已用完' };
  }
  if (
    enforceTurn &&
    state.mode === 'coop' &&
    playerIndex !== null &&
    playerIndex !== state.coopBlockTurnIndex
  ) {
    return { ok: false, reason: '輪到隊友放置石牆！' };
  }

  const prevHandIdx = state.selectedHandIndex;
  const prevRot = state.rotation;
  const useHandIdx =
    typeof handIndex === 'number' && handIndex >= 0 && handIndex < state.hand.length
      ? handIndex
      : state.selectedHandIndex;
  state.selectedHandIndex = useHandIdx;
  if (typeof rotation === 'number') {
    state.rotation = ((rotation % 4) + 4) % 4;
  }

  const card = getSelectedCard(state);
  if (!card) {
    state.selectedHandIndex = prevHandIdx;
    state.rotation = prevRot;
    return { ok: false, reason: '本回合 3 件方塊已用完' };
  }

  const preview = previewSelectedBlock(state, anchorCol, anchorRow);
  if (!preview.ok) {
    if (handIndex !== null) state.selectedHandIndex = prevHandIdx;
    if (rotation !== null) state.rotation = prevRot;
    return preview;
  }

  const placedShapeId = card.shapeId;
  if (!state.wallShapeMap) state.wallShapeMap = {};
  for (const c of preview.cells) {
    const idx = cellIndex(c.col, c.row, state.cols);
    state.grid[idx] = CELL.WALL;
    state.wallShapeMap[idx] = placedShapeId;
  }

  state.distanceField = preview.distanceField;
  state.spawnPaths = preview.paths;
  state.totalPathLength = preview.nextDist;

  // Reroute any active enemies cleanly from their current cell
  for (const e of state.enemies) {
    if (e.dead || e.reachedCore) continue;
    const ec = Math.max(0, Math.min(state.cols - 1, Math.round(e.x)));
    const er = Math.max(0, Math.min(state.rows - 1, Math.round(e.z)));
    const newPath = tracePath(state.distanceField, state.cols, state.rows, ec, er);
    if (newPath && newPath.length >= 1) {
      e.waypoints = newPath.slice(1);
      e.remainingPathDist = computeRemainingPathDist(e);
    }
  }

  // Consume card without refilling (strictly per-round limit)
  state.hand.splice(state.selectedHandIndex, 1);
  state.blocksPlacedThisRound += 1;
  if (state.mode === 'coop') {
    state.coopBlockTurnIndex = 1 - state.coopBlockTurnIndex;
  }
  state.selectedHandIndex = Math.min(state.selectedHandIndex, Math.max(0, state.hand.length - 1));
  if (rotation !== null) state.rotation = prevRot;
  if (state.hand.length === 0) {
    state.tool = 'none';
  }

  state.events.push({
    type: 'block_placed',
    shapeId: placedShapeId,
    cells: preview.cells,
    delta: preview.delta,
    color: preview.color,
    remaining: state.hand.length,
    playerIndex: playerIndex ?? state.localPlayerIndex ?? 0,
  });

  return {
    ok: true,
    shapeId: placedShapeId,
    cells: preview.cells,
    delta: preview.delta,
    nextDist: preview.nextDist,
    remaining: state.hand.length,
  };
}

export function getTowerFootprintCells(col, row, footprint = 1) {
  const cells = [];
  for (let dr = 0; dr < footprint; dr++) {
    for (let dc = 0; dc < footprint; dc++) {
      cells.push({ col: col + dc, row: row + dr });
    }
  }
  return cells;
}

export function computeTowerStats(state, tower) {
  const def = TOWERS[tower.type];
  if (!def) {
    return {
      damage: 0,
      fireRate: 0,
      range: 0,
      splashRadius: 0,
      slowFactor: 0,
      slowDuration: 0,
      burnDps: 0,
      burnDuration: 0,
      armorPierce: 0,
      chainCount: 0,
      chainDamageRatio: 0,
      applySunder: false,
      applyBountyBrand: false,
      upgradeCost: null,
      sellRefund: 0,
    };
  }

  const levelIdx = Math.max(0, Math.min(MAX_TOWER_LEVEL - 1, (tower.level || 1) - 1));
  const lvlStats = TOWER_LEVEL_STATS[levelIdx];
  const ownerPlayer = state ? getPlayer(state, tower.ownerIndex ?? state.localPlayerIndex ?? 0) : null;
  const mods = ownerPlayer?.modifiers || state?.modifiers || {
    damageMult: 1,
    fireRateMult: 1,
    rangeBonus: 0,
    splashMult: 1,
    slowBonus: 0,
    slowDurationBonus: 0,
  };
  const runeId = tower.rune?.runeId || null;

  let damage = def.damage * lvlStats.dmg * mods.damageMult;
  const fireRate = def.fireRate * lvlStats.rate * mods.fireRateMult;
  const range = def.range + lvlStats.rangeBonus + mods.rangeBonus;

  let splashRadius = def.splashRadius ? def.splashRadius * mods.splashMult : 0;
  let slowFactor = def.slowFactor
    ? Math.min(0.75, def.slowFactor + levelIdx * (def.slowPerLevel || 0) + (mods.slowBonus || 0))
    : 0;
  const slowDuration = def.slowDuration
    ? def.slowDuration + (mods.slowDurationBonus || 0)
    : 0;

  let burnDps = def.burnDps ? def.burnDps * lvlStats.dmg * mods.damageMult : 0;
  let burnDuration = def.burnDuration || 0;
  const armorPierce = def.armorPierce || 0;

  let chainCount = 0;
  let chainDamageRatio = 0;
  let applySunder = false;
  let applyBountyBrand = false;

  if (runeId === 'ember') {
    if (burnDps > 0) {
      burnDps *= 1.5;
      burnDuration = Math.max(burnDuration, 3.0);
    } else {
      burnDps = (7 + (tower.level || 1) * 3) * mods.damageMult;
      burnDuration = 2.6;
    }
  } else if (runeId === 'sunder') {
    applySunder = true;
  } else if (runeId === 'chain') {
    if (splashRadius > 0) {
      splashRadius *= 1.35;
      damage *= 1.15;
    } else {
      chainCount = 2;
      chainDamageRatio = 0.55;
    }
  } else if (runeId === 'bounty') {
    applyBountyBrand = true;
  }

  const upgradeCost =
    tower.level < MAX_TOWER_LEVEL
      ? Math.round(def.cost * UPGRADE_COST_MULT[tower.level])
      : null;
  const sellRefund = Math.round((tower.totalInvested ?? def.cost) * SELL_REFUND_RATE);

  return {
    damage: Math.round(damage * 10) / 10,
    fireRate: Math.round(fireRate * 100) / 100,
    range: Math.round(range * 100) / 100,
    splashRadius: Math.round(splashRadius * 100) / 100,
    slowFactor: Math.round(slowFactor * 100) / 100,
    slowDuration: Math.round(slowDuration * 100) / 100,
    burnDps: Math.round(burnDps * 10) / 10,
    burnDuration: Math.round(burnDuration * 100) / 100,
    armorPierce,
    chainCount,
    chainDamageRatio,
    applySunder,
    applyBountyBrand,
    upgradeCost,
    sellRefund,
  };
}

function syncTowerCachedStats(state, tower) {
  const stats = computeTowerStats(state, tower);
  tower.damage = stats.damage;
  tower.fireRate = stats.fireRate;
  tower.range = stats.range;
  return stats;
}

function syncAllTowerStats(state) {
  for (const t of state.towers) {
    syncTowerCachedStats(state, t);
  }
}

export function getTowerAtCell(state, col, row) {
  if (col < 0 || col >= state.cols || row < 0 || row >= state.rows) return null;
  const id = state.towerGrid[cellIndex(col, row, state.cols)];
  if (id === -1) return null;
  return state.towers.find((t) => t.id === id) || null;
}

export function canPlaceTower(state, col, row, towerType = 'arrow', { playerIndex = null } = {}) {
  const def = TOWERS[towerType];
  if (!def) return { ok: false, reason: '未知防禦塔', cells: [], centerX: col, centerZ: row };

  const footprint = def.footprint || 1;
  const cells = getTowerFootprintCells(col, row, footprint);
  const centerX = col + (footprint - 1) * 0.5;
  const centerZ = row + (footprint - 1) * 0.5;

  if (state.phase !== 'prep') {
    return {
      ok: false,
      reason:
        state.phase === 'combat'
          ? '守城階段無法建造防禦塔（僅可升級已建塔）'
          : state.phase === 'reward'
            ? '請先選擇波次獎勵'
            : '目前無法建造防禦塔',
      def,
      cells,
      centerX,
      centerZ,
    };
  }

  for (const c of cells) {
    if (c.col < 0 || c.col >= state.cols || c.row < 0 || c.row >= state.rows) {
      return {
        ok: false,
        reason: footprint > 1 ? '超出邊界（迫擊炮需 2×2 連續石牆）' : '超出地圖邊界',
        def,
        cells,
        centerX,
        centerZ,
      };
    }
    const idx = cellIndex(c.col, c.row, state.cols);
    if (state.grid[idx] !== CELL.WALL) {
      return {
        ok: false,
        reason: footprint > 1 ? '迫擊炮必須建造在 2×2 連續石牆平台' : '防禦塔必須建造在已放置的方塊石牆頂端',
        def,
        cells,
        centerX,
        centerZ,
      };
    }
    if (state.towerGrid[idx] !== -1) {
      return {
        ok: false,
        reason: footprint > 1 ? '2×2 平台中已有其他防禦塔' : '該格已有防禦塔',
        def,
        cells,
        centerX,
        centerZ,
      };
    }
  }

  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  const player = getPlayer(state, pIdx);
  if (player.gold < def.cost) {
    return {
      ok: false,
      reason: `金幣不足（需 ${def.cost}g）`,
      def,
      cells,
      centerX,
      centerZ,
    };
  }

  return { ok: true, reason: '', def, cells, centerX, centerZ };
}

export function placeTower(state, col, row, towerType = 'arrow', { playerIndex = null } = {}) {
  if (state.phase === 'victory' || state.phase === 'defeat') {
    return { ok: false, reason: '遊戲已結束' };
  }
  if (state.phase === 'reward') {
    return { ok: false, reason: '請先選擇波次獎勵' };
  }
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  const check = canPlaceTower(state, col, row, towerType, { playerIndex: pIdx });
  if (!check.ok) return check;

  const { def, cells, centerX, centerZ } = check;
  const footprint = def.footprint || 1;
  const player = getPlayer(state, pIdx);

  const tower = {
    id: state.nextEntityId++,
    type: def.id,
    ownerIndex: pIdx,
    col,
    row,
    footprint,
    cells,
    centerX,
    centerZ,
    level: 1,
    totalInvested: def.cost,
    rune: null,
    damage: def.damage,
    fireRate: def.fireRate,
    range: def.range,
    projectileSpeed: def.projectileSpeed,
    targeting: def.defaultTargeting,
    cooldown: 0,
    angle: Math.PI, // facing North (-Z) toward spawns by default
    recoil: 0,
    elevation: 0.88,
  };

  syncTowerCachedStats(state, tower);

  player.gold -= def.cost;
  syncLocalPlayerView(state);
  for (const c of cells) {
    state.towerGrid[cellIndex(c.col, c.row, state.cols)] = tower.id;
  }
  state.towers.push(tower);
  state.events.push({ type: 'tower_placed', tower });
  return { ok: true, tower };
}

export function upgradeTower(state, towerId, { playerIndex = null } = {}) {
  if (state.phase === 'victory' || state.phase === 'defeat') {
    return { ok: false, reason: '遊戲已結束' };
  }
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower) return { ok: false, reason: '找不到指定防禦塔' };
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  if (state.mode === 'coop' && (tower.ownerIndex ?? 0) !== pIdx) {
    return { ok: false, reason: '只能操作自己建造的防禦塔' };
  }
  if (tower.level >= MAX_TOWER_LEVEL) {
    return { ok: false, reason: '已達最高等級（Lv.3）' };
  }
  const player = getPlayer(state, pIdx);
  const stats = computeTowerStats(state, tower);
  const cost = stats.upgradeCost;
  if (cost === null || player.gold < cost) {
    return { ok: false, reason: `金幣不足（需 ${cost}g）` };
  }

  player.gold -= cost;
  syncLocalPlayerView(state);
  tower.level += 1;
  tower.totalInvested += cost;
  syncTowerCachedStats(state, tower);
  state.events.push({ type: 'tower_upgraded', tower, cost });
  return { ok: true, tower, cost };
}

export function sellTower(state, towerId, { playerIndex = null } = {}) {
  const idx = state.towers.findIndex((t) => t.id === towerId);
  if (idx === -1) return { ok: false, reason: '找不到指定防禦塔' };
  const tower = state.towers[idx];
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  if (state.mode === 'coop' && (tower.ownerIndex ?? 0) !== pIdx) {
    return { ok: false, reason: '只能操作自己建造的防禦塔' };
  }
  const player = getPlayer(state, pIdx);
  const refund = Math.round(tower.totalInvested * SELL_REFUND_RATE);

  const cells = tower.cells || getTowerFootprintCells(tower.col, tower.row, tower.footprint || 1);
  for (const c of cells) {
    state.towerGrid[cellIndex(c.col, c.row, state.cols)] = -1;
  }

  let returnedRune = null;
  if (tower.rune) {
    returnedRune = tower.rune;
    player.runeInventory.push(returnedRune);
    tower.rune = null;
  }

  state.towers.splice(idx, 1);
  player.gold += refund;
  syncLocalPlayerView(state);
  if (state.selectedTowerId === towerId) {
    state.selectedTowerId = null;
  }

  state.events.push({
    type: 'tower_sold',
    towerId,
    col: tower.col,
    row: tower.row,
    centerX: tower.centerX ?? tower.col,
    centerZ: tower.centerZ ?? tower.row,
    refund,
    returnedRune,
  });
  return { ok: true, refund, returnedRune };
}

export function cycleTowerTargeting(state, towerId, mode = null, { playerIndex = null } = {}) {
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower) return { ok: false, reason: '找不到指定防禦塔' };
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  if (state.mode === 'coop' && (tower.ownerIndex ?? 0) !== pIdx) {
    return { ok: false, reason: '只能操作自己建造的防禦塔' };
  }
  if (mode && TARGETING_MODES.includes(mode)) {
    tower.targeting = mode;
  } else {
    const cur = TARGETING_MODES.indexOf(tower.targeting);
    tower.targeting = TARGETING_MODES[(cur + 1) % TARGETING_MODES.length];
  }
  state.events.push({ type: 'tower_targeting_changed', tower });
  return { ok: true, targeting: tower.targeting };
}

export function grantRune(state, runeId, { playerIndex = null } = {}) {
  if (!RUNES[runeId]) return null;
  const rune = {
    uid: state.nextRuneUid++,
    runeId,
  };
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  const player = getPlayer(state, pIdx);
  player.runeInventory.push(rune);
  syncLocalPlayerView(state);
  return rune;
}

export function socketRune(state, towerId, runeUid, { playerIndex = null } = {}) {
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower) return { ok: false, reason: '找不到指定防禦塔' };
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  if (state.mode === 'coop' && (tower.ownerIndex ?? 0) !== pIdx) {
    return { ok: false, reason: '只能操作自己建造的防禦塔' };
  }
  const player = getPlayer(state, pIdx);
  const invIdx = player.runeInventory.findIndex((r) => r.uid === runeUid);
  if (invIdx === -1) return { ok: false, reason: '背包中找不到該符文' };

  const newRune = player.runeInventory.splice(invIdx, 1)[0];
  if (tower.rune) {
    player.runeInventory.push(tower.rune);
  }
  tower.rune = newRune;
  syncLocalPlayerView(state);
  syncTowerCachedStats(state, tower);
  state.events.push({ type: 'tower_rune_changed', tower });
  return { ok: true, tower, rune: newRune };
}

export function unsocketRune(state, towerId, { playerIndex = null } = {}) {
  const tower = state.towers.find((t) => t.id === towerId);
  if (!tower) return { ok: false, reason: '找不到指定防禦塔' };
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  if (state.mode === 'coop' && (tower.ownerIndex ?? 0) !== pIdx) {
    return { ok: false, reason: '只能操作自己建造的防禦塔' };
  }
  if (!tower.rune) return { ok: false, reason: '該防禦塔尚未鑲嵌符文' };
  const player = getPlayer(state, pIdx);
  const removed = tower.rune;
  tower.rune = null;
  player.runeInventory.push(removed);
  syncLocalPlayerView(state);
  syncTowerCachedStats(state, tower);
  state.events.push({ type: 'tower_rune_changed', tower });
  return { ok: true, tower, rune: removed };
}

export function startNextWave(state, { isTimeout = false } = {}) {
  if (state.phase !== 'prep') return { ok: false, reason: '波次進行中或尚未選擇獎勵' };
  if (state.waveIndex >= state.waves.length) return { ok: false, reason: '已完成所有波次' };

  let earlyBonus = 0;
  if (!isTimeout && state.waveIndex >= 1 && state.prepTimeRemaining > 0) {
    earlyBonus = Math.min(15, Math.floor(state.prepTimeRemaining / 10) * 2);
    if (state.mode === 'coop' && Array.isArray(state.players)) {
      state.players[0].gold += earlyBonus;
      state.players[1].gold += earlyBonus;
      syncLocalPlayerView(state);
    } else {
      state.gold += earlyBonus;
    }
  }
  if (state.mode === 'coop' && Array.isArray(state.players)) {
    state.players[0].ready = false;
    state.players[1].ready = false;
  }

  // Destroy any unused block cards from this prep round
  const discarded = state.hand.length;
  state.hand = [];
  state.selectedHandIndex = 0;
  if (discarded > 0) {
    state.events.push({ type: 'cards_discarded', count: discarded, wave: state.waveIndex + 1 });
  }

  const wave = state.waves[state.waveIndex];
  const queue = [];
  let t = 0.2;
  for (const group of wave.groups) {
    for (let i = 0; i < group.count; i++) {
      queue.push({ time: t, type: group.type });
      t += group.spacing;
    }
    t += 0.6;
  }

  state.prepTimeRemaining = 0;
  state.spawnQueue = queue;
  state.waveTotalEnemies = queue.length;
  state.phase = 'combat';
  state.events.push({
    type: 'wave_started',
    wave: state.waveIndex + 1,
    discarded,
    earlyBonus,
    totalEnemies: queue.length,
    isBossWave: !!wave.isBossWave,
  });
  return { ok: true, discarded, earlyBonus, totalEnemies: queue.length, isBossWave: !!wave.isBossWave };
}

export function toggleSpeed(state) {
  state.speed = state.speed === 1 ? 2 : 1;
  return state.speed;
}

export function computeRemainingPathDist(enemy) {
  if (!enemy.waypoints || enemy.waypoints.length === 0) return 0;
  let dist = Math.hypot(enemy.waypoints[0].col - enemy.x, enemy.waypoints[0].row - enemy.z);
  for (let i = 1; i < enemy.waypoints.length; i++) {
    dist += Math.hypot(
      enemy.waypoints[i].col - enemy.waypoints[i - 1].col,
      enemy.waypoints[i].row - enemy.waypoints[i - 1].row
    );
  }
  return dist;
}

export function computeEnemyWaveStats(type, waveIndex = 0) {
  const def = ENEMIES[type];
  if (!def) return { maxHp: 1, speed: 1, armor: 0 };
  const idx = Math.max(0, waveIndex);
  const hpMult = Math.pow(WAVE_HP_GROWTH, idx);
  const speedMult = Math.min(1.25, 1 + idx * WAVE_SPEED_GROWTH);
  const baseArmor = def.armor || 0;
  const armor =
    baseArmor > 0
      ? Math.min(0.62, baseArmor + Math.max(0, idx - 1) * WAVE_ARMOR_GROWTH)
      : Math.min(0.15, Math.max(0, idx - 4) * 0.015);
  return {
    maxHp: Math.max(1, Math.round(def.hp * hpMult)),
    speed: Math.round(def.speed * speedMult * 1000) / 1000,
    armor: Math.round(armor * 1000) / 1000,
  };
}

export function spawnEnemyAt(state, type, spawnIndex = null, overridePos = null) {
  const def = ENEMIES[type];
  if (!def) return null;

  let x;
  let z;
  let waypoints;
  let heading;
  let travelled = 0;

  if (overridePos) {
    x = overridePos.x;
    z = overridePos.z;
    waypoints = overridePos.waypoints ? overridePos.waypoints.map((p) => ({ col: p.col, row: p.row })) : [];
    heading = overridePos.heading ?? 0;
    travelled = overridePos.travelled ?? 0;
  } else {
    const idx = spawnIndex !== null ? spawnIndex : (state.spawnRoundRobin++ % state.spawns.length);
    const spawn = state.spawns[idx];
    const path = tracePath(state.distanceField, state.cols, state.rows, spawn.col, spawn.row);
    waypoints = path ? path.slice(1) : [];
    x = spawn.col;
    z = spawn.row;
    heading = waypoints.length > 0
      ? Math.atan2(waypoints[0].col - spawn.col, waypoints[0].row - spawn.row)
      : 0;
  }

  const { maxHp, speed, armor } = computeEnemyWaveStats(type, state.waveIndex);

  const enemy = {
    id: state.nextEntityId++,
    type: def.id,
    name: def.name,
    icon: def.icon || '👾',
    x,
    z,
    heading,
    hp: maxHp,
    maxHp,
    speed,
    armor,
    bounty: def.bounty,
    coreDamage: def.coreDamage,
    color: def.color,
    scale: def.scale,
    isBoss: !!def.isBoss,
    maxSlow: def.maxSlow ?? 0.7,
    waypoints,
    remainingPathDist: 0,
    travelled,
    hitFlash: 0,
    slowFactor: 0,
    slowTimer: 0,
    burnDps: 0,
    burnTimer: 0,
    sunderTimer: 0,
    bountyBrandTimer: 0,
    healCooldown: def.healInterval || 0,
    dead: false,
    reachedCore: false,
  };
  enemy.remainingPathDist = computeRemainingPathDist(enemy);
  state.enemies.push(enemy);
  return enemy;
}

/**
 * Select a living target within range using the tower's targeting priority.
 * Default "first" picks the enemy with the SMALLEST remaining path distance to Castle.
 */
export function selectTarget(tower, enemies, effectiveRange = null) {
  const range = effectiveRange ?? tower.range;
  const rangeSq = range * range;
  const cx = tower.centerX ?? tower.col;
  const cz = tower.centerZ ?? tower.row;
  let best = null;
  let bestScore = Infinity;

  for (const e of enemies) {
    if (e.dead || e.reachedCore) continue;
    const dx = e.x - cx;
    const dz = e.z - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq > rangeSq) continue;

    let score;
    if (tower.targeting === 'closest') {
      score = dSq;
    } else if (tower.targeting === 'strongest') {
      score = -e.hp;
    } else {
      score = e.remainingPathDist;
    }

    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

function handleEnemyKilled(state, target) {
  if (target.dead) return;
  target.dead = true;

  const bonusBounty =
    target.bountyBrandTimer > 0 ? Math.max(2, Math.round(target.bounty * 0.3)) : 0;
  const totalBounty = target.bounty + bonusBounty;
  if (state.mode === 'coop' && Array.isArray(state.players)) {
    const share = Math.max(1, Math.round(totalBounty * COOP_BOUNTY_SHARE));
    state.players[0].gold += share;
    state.players[1].gold += share;
    syncLocalPlayerView(state);
  } else {
    state.gold += totalBounty;
  }

  state.events.push({
    type: 'enemy_killed',
    enemy: target,
    bounty: target.bounty,
    bonusBounty,
  });

  const def = ENEMIES[target.type];
  if (def && def.splitCount > 0 && def.splitType) {
    const splitCount = def.splitCount;
    const perpX = -Math.cos(target.heading || 0);
    const perpZ = Math.sin(target.heading || 0);
    for (let i = 0; i < splitCount; i++) {
      const sign = i === 0 ? -1 : 1;
      const ox = Math.max(0, Math.min(state.cols - 1, target.x + perpX * 0.14 * sign));
      const oz = Math.max(0, Math.min(state.rows - 1, target.z + perpZ * 0.14 * sign));
      spawnEnemyAt(state, def.splitType, null, {
        x: ox,
        z: oz,
        waypoints: target.waypoints,
        heading: target.heading,
        travelled: target.travelled + (i === 0 ? 0.08 : -0.08),
      });
    }
    state.waveTotalEnemies += splitCount;
    state.events.push({
      type: 'enemy_split',
      x: target.x,
      z: target.z,
      count: splitCount,
    });
  }
}

export function applyDamageToEnemy(state, target, rawDamage, opts = {}) {
  if (!target || target.dead || target.reachedCore) return 0;

  if (opts.applySunder) {
    target.sunderTimer = Math.max(target.sunderTimer, 3.5);
  }
  if (opts.applyBountyBrand) {
    target.bountyBrandTimer = Math.max(target.bountyBrandTimer, 4.0);
  }

  const effectiveArmor =
    Math.max(0, target.armor - (target.sunderTimer > 0 ? 0.3 : 0)) *
    (1 - (opts.armorPierce || 0));
  const sunderAmp = target.sunderTimer > 0 ? 1.12 : 1.0;
  const dealt = Math.max(1, rawDamage * (1 - effectiveArmor) * sunderAmp);

  target.hp -= dealt;
  target.hitFlash = 0.14;

  if (opts.slowFactor > 0 && opts.slowDuration > 0) {
    const capped = Math.min(target.maxSlow ?? 0.7, opts.slowFactor);
    if (capped >= target.slowFactor || target.slowTimer <= 0) {
      target.slowFactor = capped;
    }
    target.slowTimer = Math.max(target.slowTimer, opts.slowDuration);
  }

  if (opts.burnDps > 0 && opts.burnDuration > 0) {
    if (opts.burnDps >= target.burnDps || target.burnTimer <= 0) {
      target.burnDps = opts.burnDps;
    }
    target.burnTimer = Math.max(target.burnTimer, opts.burnDuration);
  }

  state.events.push({
    type: 'enemy_hit',
    x: target.x,
    z: target.z,
    damage: Math.round(dealt),
    sourceType: opts.sourceType || null,
  });

  if (target.hp <= 0) {
    handleEnemyKilled(state, target);
  }
  return dealt;
}

export function generateRewardChoices(state) {
  const runeChoices = REWARD_POOL.filter((r) => r.kind === 'rune');
  const otherChoices = REWARD_POOL.filter((r) => {
    if (r.kind === 'rune') return false;
    if (r.kind === 'heal' && state.coreHp >= state.maxCoreHp) return false;
    return true;
  });

  const picked = [];
  const usedIds = new Set();

  // Guarantee at least 1 rune choice on odd cleared waves (waveIndex already incremented: 1,3,5,7,9,11)
  if (state.waveIndex % 2 === 1 && runeChoices.length > 0) {
    const r = runeChoices[Math.floor(state.rng() * runeChoices.length)];
    picked.push({ ...r });
    usedIds.add(r.id);
  }

  const combined = [...runeChoices, ...otherChoices].filter((c) => !usedIds.has(c.id));
  while (picked.length < 3 && combined.length > 0) {
    const idx = Math.floor(state.rng() * combined.length);
    const [choice] = combined.splice(idx, 1);
    if (!usedIds.has(choice.id)) {
      picked.push({ ...choice });
      usedIds.add(choice.id);
    }
  }
  return picked;
}

export function pickReward(state, choiceIndex, { playerIndex = null } = {}) {
  if (state.phase !== 'reward') {
    return { ok: false, reason: '目前沒有可選獎勵' };
  }
  const pIdx = playerIndex ?? state.localPlayerIndex ?? 0;
  const player = getPlayer(state, pIdx);
  const choice = player.pendingRewards[choiceIndex];
  if (!choice) {
    return { ok: false, reason: '無效的獎勵選項' };
  }

  if (choice.kind === 'rune') {
    grantRune(state, choice.runeId, { playerIndex: pIdx });
  } else if (choice.kind === 'buff') {
    if (choice.stat === 'damageMult' || choice.stat === 'fireRateMult' || choice.stat === 'splashMult') {
      player.modifiers[choice.stat] = Math.round((player.modifiers[choice.stat] + choice.amount) * 100) / 100;
    } else if (choice.stat === 'rangeBonus' || choice.stat === 'slowBonus') {
      player.modifiers[choice.stat] = Math.round((player.modifiers[choice.stat] + choice.amount) * 100) / 100;
      if (choice.durationAmount) {
        player.modifiers.slowDurationBonus =
          Math.round((player.modifiers.slowDurationBonus + choice.durationAmount) * 100) / 100;
      }
    }
    syncAllTowerStats(state);
  } else if (choice.kind === 'gold') {
    player.gold += choice.amount;
  } else if (choice.kind === 'heal') {
    state.coreHp = Math.min(state.maxCoreHp, state.coreHp + choice.amount);
  } else if (choice.kind === 'block_bonus') {
    state.nextRoundExtraBlocks += choice.blocks || 1;
    player.gold += choice.gold || 0;
  }

  player.acquiredRewards.push(choice);
  player.pendingRewards = [];
  syncLocalPlayerView(state);

  state.events.push({ type: 'reward_picked', playerIndex: pIdx, reward: choice });

  const waitingOther =
    state.mode === 'coop' &&
    Array.isArray(state.players) &&
    (state.players[0].pendingRewards.length > 0 || state.players[1].pendingRewards.length > 0);
  if (waitingOther) {
    return { ok: true, reward: choice, waitingPeer: true };
  }

  state.phase = 'prep';
  const drawCount = PREP_CARDS_PER_ROUND + state.nextRoundExtraBlocks;
  state.nextRoundExtraBlocks = 0;
  drawPrepHand(state, drawCount);
  state.waveTotalEnemies = getWaveTotalEnemies(state.waves[state.waveIndex]);
  state.prepTimeRemaining = state.prepTimeLimit;
  state.tool = 'none';
  if (state.mode === 'coop' && Array.isArray(state.players)) {
    state.players[0].ready = false;
    state.players[1].ready = false;
  }

  state.events.push({
    type: 'prep_started',
    wave: state.waveIndex + 1,
    cards: state.hand.length,
    timer: state.prepTimeRemaining,
  });
  return { ok: true, reward: choice, waitingPeer: false };
}

/**
 * Advance simulation by rawDt seconds.
 * Prep countdown ticks in REAL TIME (not scaled by state.speed).
 * Reward phase pauses the prep countdown until player selects a reward.
 * Combat movement/attacks scale by state.speed with corner carry-over.
 */
export function stepSimulation(state, rawDt) {
  if (state.phase === 'victory' || state.phase === 'defeat') return;
  const clamped = Math.min(Math.max(rawDt, 0), 0.1);

  if (state.phase === 'reward') {
    state.elapsed += clamped;
    for (const t of state.towers) {
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - clamped * 5);
    }
    return;
  }

  if (state.phase === 'prep') {
    state.elapsed += clamped;
    for (const t of state.towers) {
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - clamped * 5);
    }
    state.prepTimeRemaining = Math.max(0, state.prepTimeRemaining - clamped);
    if (state.prepTimeRemaining <= 0) {
      state.events.push({ type: 'prep_timeout', wave: state.waveIndex + 1 });
      startNextWave(state, { isTimeout: true });
    }
    return;
  }

  const dt = clamped * state.speed;
  state.elapsed += dt;

  // 1. Spawn scheduled enemies
  if (state.phase === 'combat' && state.spawnQueue.length > 0) {
    for (let i = state.spawnQueue.length - 1; i >= 0; i--) {
      state.spawnQueue[i].time -= dt;
      if (state.spawnQueue[i].time <= 0) {
        const entry = state.spawnQueue.splice(i, 1)[0];
        spawnEnemyAt(state, entry.type);
      }
    }
  }

  // 2. Enemy status effects, healer pulses, and movement with corner carry-over
  const hpMult = Math.pow(WAVE_HP_GROWTH, state.waveIndex);
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.dead || e.reachedCore) continue;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

    if (e.slowTimer > 0) {
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.slowTimer <= 0) e.slowFactor = 0;
    }
    if (e.sunderTimer > 0) {
      e.sunderTimer = Math.max(0, e.sunderTimer - dt);
    }
    if (e.bountyBrandTimer > 0) {
      e.bountyBrandTimer = Math.max(0, e.bountyBrandTimer - dt);
    }
    if (e.burnTimer > 0) {
      const tickBurn = e.burnDps * dt;
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      if (e.burnTimer <= 0) e.burnDps = 0;
      e.hp -= tickBurn;
      if (e.hp <= 0) {
        handleEnemyKilled(state, e);
        continue;
      }
    }

    const def = ENEMIES[e.type];
    if (def && def.healInterval) {
      e.healCooldown -= dt;
      if (e.healCooldown <= 0) {
        e.healCooldown = def.healInterval;
        const rSq = def.healRadius * def.healRadius;
        const candidates = [];
        for (const ally of state.enemies) {
          if (ally.dead || ally.reachedCore) continue;
          if (ally.hp >= ally.maxHp) continue;
          const dx = ally.x - e.x;
          const dz = ally.z - e.z;
          const dSq = dx * dx + dz * dz;
          if (dSq <= rSq) {
            candidates.push({ ally, deficit: ally.maxHp - ally.hp });
          }
        }
        candidates.sort((a, b) => b.deficit - a.deficit);
        let healedAny = false;
        for (const c of candidates.slice(0, 4)) {
          const ally = c.ally;
          const selfMult = ally.id === e.id ? 0.5 : 1.0;
          const antiHealMult = ally.burnTimer > 0 ? 0.5 : 1.0;
          const amt = def.healAmount * hpMult * selfMult * antiHealMult;
          ally.hp = Math.min(ally.maxHp, ally.hp + amt);
          healedAny = true;
        }
        if (healedAny) {
          state.events.push({
            type: 'enemy_heal',
            x: e.x,
            z: e.z,
            radius: def.healRadius,
          });
        }
      }
    }

    const slowActive = e.slowTimer > 0 ? Math.min(e.maxSlow ?? 0.7, e.slowFactor) : 0;
    let budget = e.speed * (1 - slowActive) * dt;
    while (budget > 0 && e.waypoints.length > 0) {
      const target = e.waypoints[0];
      const dx = target.col - e.x;
      const dz = target.row - e.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 1e-5) {
        e.heading = Math.atan2(dx, dz);
      }

      if (dist <= budget) {
        e.x = target.col;
        e.z = target.row;
        e.travelled += dist;
        budget -= dist;
        e.waypoints.shift();
      } else {
        const inv = 1 / dist;
        e.x += dx * inv * budget;
        e.z += dz * inv * budget;
        e.travelled += budget;
        budget = 0;
      }
    }

    e.remainingPathDist = computeRemainingPathDist(e);

    if (e.waypoints.length === 0) {
      e.reachedCore = true;
      state.coreHp = Math.max(0, state.coreHp - e.coreDamage);
      state.events.push({ type: 'core_hit', damage: e.coreDamage, x: e.x, z: e.z });
      if (state.coreHp <= 0) {
        state.phase = 'defeat';
        state.events.push({ type: 'defeat' });
        return;
      }
    }
  }

  // 3. Towers aim & fire
  for (const t of state.towers) {
    const stats = computeTowerStats(state, t);
    t.damage = stats.damage;
    t.fireRate = stats.fireRate;
    t.range = stats.range;

    if (t.cooldown > 0) t.cooldown = Math.max(0, t.cooldown - dt);
    if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 5);

    const target = selectTarget(t, state.enemies, stats.range);
    if (target) {
      const cx = t.centerX ?? t.col;
      const cz = t.centerZ ?? t.row;
      t.angle = Math.atan2(target.x - cx, target.z - cz);
      if (t.cooldown <= 0) {
        t.cooldown = 1 / Math.max(0.05, stats.fireRate);
        t.recoil = 1;
        const def = TOWERS[t.type] || TOWERS.arrow;
        const startY = t.elevation + (t.type === 'mortar' ? 1.15 : 0.72);
        const totalDist = Math.max(0.5, Math.hypot(target.x - cx, target.z - cz));
        state.projectiles.push({
          id: state.nextEntityId++,
          towerType: t.type,
          runeId: t.rune?.runeId || null,
          startX: cx,
          startY,
          startZ: cz,
          x: cx,
          y: startY,
          z: cz,
          targetId: target.id,
          lastX: target.x,
          lastZ: target.z,
          totalDist,
          progress: 0,
          speed: def.projectileSpeed,
          arcHeight: def.arcHeight || 0,
          damage: stats.damage,
          splashRadius: stats.splashRadius,
          slowFactor: stats.slowFactor,
          slowDuration: stats.slowDuration,
          burnDps: stats.burnDps,
          burnDuration: stats.burnDuration,
          armorPierce: stats.armorPierce,
          chainCount: stats.chainCount,
          chainDamageRatio: stats.chainDamageRatio,
          applySunder: stats.applySunder,
          applyBountyBrand: stats.applyBountyBrand,
          done: false,
        });
        state.events.push({ type: 'tower_shot', tower: t });
      }
    }
  }

  // 4. Advance projectiles & resolve hits / splash / chain arcs
  for (const p of state.projectiles) {
    if (p.done) continue;
    const isMortar = p.towerType === 'mortar';
    const target = state.enemies.find((e) => e.id === p.targetId && !e.dead && !e.reachedCore);
    if (target && !isMortar) {
      p.lastX = target.x;
      p.lastZ = target.z;
    }

    let hit = false;
    if (isMortar) {
      const travelTime = p.totalDist / Math.max(0.5, p.speed);
      p.progress = Math.min(1, p.progress + dt / Math.max(0.18, travelTime));
      p.x = p.startX + (p.lastX - p.startX) * p.progress;
      p.z = p.startZ + (p.lastZ - p.startZ) * p.progress;
      const baseLineY = p.startY * (1 - p.progress) + 0.18 * p.progress;
      p.y = baseLineY + Math.sin(p.progress * Math.PI) * (p.arcHeight || 2.8);
      if (p.progress >= 1) hit = true;
    } else {
      const dx = p.lastX - p.x;
      const dz = p.lastZ - p.z;
      const dist = Math.hypot(dx, dz);
      const step = p.speed * dt;
      if (dist <= step + 0.15) {
        p.x = p.lastX;
        p.z = p.lastZ;
        hit = true;
      } else {
        const inv = 1 / dist;
        p.x += dx * inv * step;
        p.z += dz * inv * step;
      }
    }

    if (hit) {
      p.done = true;
      const dmgOpts = {
        armorPierce: p.armorPierce,
        slowFactor: p.slowFactor,
        slowDuration: p.slowDuration,
        burnDps: p.burnDps,
        burnDuration: p.burnDuration,
        applySunder: p.applySunder,
        applyBountyBrand: p.applyBountyBrand,
        sourceType: p.towerType,
      };

      if (p.splashRadius > 0) {
        const rSq = p.splashRadius * p.splashRadius;
        const snapshot = [...state.enemies];
        for (const e of snapshot) {
          if (e.dead || e.reachedCore) continue;
          const dx = e.x - p.lastX;
          const dz = e.z - p.lastZ;
          if (dx * dx + dz * dz <= rSq) {
            applyDamageToEnemy(state, e, p.damage, dmgOpts);
          }
        }
        state.events.push({
          type: 'splash_hit',
          kind: p.towerType,
          x: p.lastX,
          z: p.lastZ,
          radius: p.splashRadius,
        });
      } else if (target) {
        applyDamageToEnemy(state, target, p.damage, dmgOpts);

        if (p.chainCount > 0) {
          const hitIds = new Set([target.id]);
          const arcPoints = [{ x: target.x, z: target.z }];
          let curX = target.x;
          let curZ = target.z;
          const bounceRangeSq = 2.1 * 2.1;

          for (let b = 0; b < p.chainCount; b++) {
            let nextTarget = null;
            let bestDSq = bounceRangeSq;
            for (const cand of state.enemies) {
              if (cand.dead || cand.reachedCore || hitIds.has(cand.id)) continue;
              const dSq = (cand.x - curX) * (cand.x - curX) + (cand.z - curZ) * (cand.z - curZ);
              if (dSq <= bestDSq) {
                bestDSq = dSq;
                nextTarget = cand;
              }
            }
            if (!nextTarget) break;
            hitIds.add(nextTarget.id);
            arcPoints.push({ x: nextTarget.x, z: nextTarget.z });
            curX = nextTarget.x;
            curZ = nextTarget.z;
            applyDamageToEnemy(state, nextTarget, p.damage * (p.chainDamageRatio || 0.55), dmgOpts);
          }

          if (arcPoints.length > 1) {
            state.events.push({
              type: 'chain_arc',
              points: arcPoints,
            });
          }
        }
      }
    }
  }

  // 5. Compact dead/finished lists
  state.enemies = state.enemies.filter((e) => !e.dead && !e.reachedCore);
  state.projectiles = state.projectiles.filter((p) => !p.done);

  // 6. Check wave clear -> 3-pick-1 Reward (Waves 1..11) or Victory (after Wave 12)
  if (state.phase === 'combat' && state.spawnQueue.length === 0 && state.enemies.length === 0) {
    const wave = state.waves[state.waveIndex];
    const clearBonus =
      state.mode === 'coop'
        ? Math.round(wave.clearBonus * COOP_CLEAR_BONUS_SHARE)
        : wave.clearBonus;
    if (state.mode === 'coop' && Array.isArray(state.players)) {
      state.players[0].gold += clearBonus;
      state.players[1].gold += clearBonus;
      syncLocalPlayerView(state);
    } else {
      state.gold += clearBonus;
    }
    state.events.push({ type: 'wave_cleared', wave: state.waveIndex + 1, bonus: clearBonus });
    state.waveIndex += 1;
    if (state.waveIndex >= state.waves.length) {
      state.phase = 'victory';
      state.events.push({ type: 'victory' });
    } else {
      state.phase = 'reward';
      if (state.mode === 'coop' && Array.isArray(state.players)) {
        state.players[0].pendingRewards = generateRewardChoices(state);
        state.players[1].pendingRewards = generateRewardChoices(state);
        syncLocalPlayerView(state);
        state.events.push({
          type: 'reward_offered',
          choices: state.players[state.localPlayerIndex || 0].pendingRewards,
          clearedWave: state.waveIndex,
        });
      } else {
        state.pendingRewards = generateRewardChoices(state);
        state.events.push({
          type: 'reward_offered',
          choices: state.pendingRewards,
          clearedWave: state.waveIndex,
        });
      }
    }
  }
}

export function exportCoopSnapshot(state, { full = false } = {}) {
  const compactEnemies = state.enemies.map((e) => ({
    id: e.id,
    type: e.type,
    x: Math.round(e.x * 100) / 100,
    z: Math.round(e.z * 100) / 100,
    heading: Math.round((e.heading || 0) * 100) / 100,
    hp: Math.round(e.hp * 10) / 10,
    maxHp: e.maxHp,
    travelled: Math.round((e.travelled || 0) * 100) / 100,
    hitFlash: e.hitFlash > 0 ? 0.14 : 0,
    slowTimer: e.slowTimer > 0 ? 1 : 0,
    burnTimer: e.burnTimer > 0 ? 1 : 0,
  }));

  const compactProjectiles = state.projectiles.map((p) => ({
    id: p.id,
    towerType: p.towerType,
    x: Math.round(p.x * 100) / 100,
    y: Math.round(p.y * 100) / 100,
    z: Math.round(p.z * 100) / 100,
  }));

  if (!full) {
    return {
      full: false,
      phase: state.phase,
      waveIndex: state.waveIndex,
      waveTotalEnemies: state.waveTotalEnemies,
      spawnQueueLen: state.spawnQueue.length,
      coreHp: state.coreHp,
      speed: state.speed,
      prepTimeRemaining: Math.round(state.prepTimeRemaining * 10) / 10,
      coopBlockTurnIndex: state.coopBlockTurnIndex,
      playersGold: state.players ? [state.players[0].gold, state.players[1].gold] : [state.gold, state.gold],
      playersReady: state.players ? [!!state.players[0].ready, !!state.players[1].ready] : [false, false],
      enemies: compactEnemies,
      projectiles: compactProjectiles,
      towerAngles: state.towers.map((t) => [
        t.id,
        Math.round((t.angle || 0) * 100) / 100,
        Math.round((t.recoil || 0) * 100) / 100,
      ]),
    };
  }

  return {
    full: true,
    cols: state.cols,
    rows: state.rows,
    grid: Array.from(state.grid),
    wallShapeMap: { ...(state.wallShapeMap || {}) },
    towerGrid: Array.from(state.towerGrid),
    phase: state.phase,
    waveIndex: state.waveIndex,
    waveTotalEnemies: state.waveTotalEnemies,
    spawnQueueLen: state.spawnQueue.length,
    coreHp: state.coreHp,
    maxCoreHp: state.maxCoreHp,
    speed: state.speed,
    elapsed: Math.round(state.elapsed * 100) / 100,
    prepTimeLimit: state.prepTimeLimit,
    prepTimeRemaining: Math.round(state.prepTimeRemaining * 10) / 10,
    blocksPerRound: state.blocksPerRound,
    coopBlockTurnIndex: state.coopBlockTurnIndex,
    hand: state.hand.map((c) => ({ uid: c.uid, shapeId: c.shapeId })),
    players: state.players.map((p) => ({
      index: p.index,
      gold: p.gold,
      runeInventory: p.runeInventory.map((r) => ({ uid: r.uid, runeId: r.runeId })),
      pendingRewards: p.pendingRewards.map((r) => ({ ...r })),
      acquiredRewards: p.acquiredRewards.map((r) => ({ ...r })),
      modifiers: { ...p.modifiers },
      ready: !!p.ready,
    })),
    towers: state.towers.map((t) => ({
      id: t.id,
      type: t.type,
      ownerIndex: t.ownerIndex ?? 0,
      col: t.col,
      row: t.row,
      footprint: t.footprint || 1,
      cells: (t.cells || []).map((c) => ({ col: c.col, row: c.row })),
      centerX: t.centerX ?? t.col,
      centerZ: t.centerZ ?? t.row,
      level: t.level,
      totalInvested: t.totalInvested,
      rune: t.rune ? { uid: t.rune.uid, runeId: t.rune.runeId } : null,
      damage: t.damage,
      fireRate: t.fireRate,
      range: t.range,
      projectileSpeed: t.projectileSpeed,
      targeting: t.targeting,
      angle: t.angle || 0,
      recoil: t.recoil || 0,
      elevation: t.elevation ?? 0.88,
    })),
    enemies: compactEnemies,
    projectiles: compactProjectiles,
  };
}

export function applyCoopSnapshot(state, snap, localPlayerIndex = 1) {
  if (!snap || typeof snap !== 'object') return { gridChanged: false, towersChanged: false };

  let gridChanged = false;
  let towersChanged = false;

  if (snap.full) {
    if (Array.isArray(snap.grid) && snap.grid.length === state.grid.length) {
      for (let i = 0; i < snap.grid.length; i++) {
        if (state.grid[i] !== snap.grid[i]) {
          state.grid[i] = snap.grid[i];
          gridChanged = true;
        }
      }
    }
    if (snap.wallShapeMap && typeof snap.wallShapeMap === 'object') {
      state.wallShapeMap = { ...snap.wallShapeMap };
    }
    if (Array.isArray(snap.towerGrid) && snap.towerGrid.length === state.towerGrid.length) {
      state.towerGrid.set(snap.towerGrid);
    }
    if (gridChanged) {
      state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);
      state.spawnPaths = computeSpawnPaths(state.spawns, state.distanceField, state.cols, state.rows);
      state.totalPathLength = sumSpawnDistances(state.spawns, state.distanceField, state.cols);
    }
    if (typeof snap.maxCoreHp === 'number') state.maxCoreHp = snap.maxCoreHp;
    if (typeof snap.prepTimeLimit === 'number') state.prepTimeLimit = snap.prepTimeLimit;
    if (typeof snap.blocksPerRound === 'number') state.blocksPerRound = snap.blocksPerRound;
    if (Array.isArray(snap.hand)) {
      state.hand = snap.hand.map((c) => ({ uid: c.uid, shapeId: c.shapeId }));
      state.selectedHandIndex = Math.min(state.selectedHandIndex, Math.max(0, state.hand.length - 1));
    }
    if (Array.isArray(snap.players) && snap.players.length === 2) {
      state.players = snap.players.map((p, idx) => ({
        index: idx,
        gold: p.gold,
        runeInventory: (p.runeInventory || []).map((r) => ({ uid: r.uid, runeId: r.runeId })),
        pendingRewards: (p.pendingRewards || []).map((r) => ({ ...r })),
        acquiredRewards: (p.acquiredRewards || []).map((r) => ({ ...r })),
        modifiers: { ...(p.modifiers || {}) },
        ready: !!p.ready,
      }));
    }
    if (Array.isArray(snap.towers)) {
      state.towers = snap.towers.map((t) => ({ ...t }));
      towersChanged = true;
      if (state.selectedTowerId != null && !state.towers.some((t) => t.id === state.selectedTowerId)) {
        state.selectedTowerId = null;
      }
    }
  } else {
    if (Array.isArray(snap.playersGold) && state.players) {
      state.players[0].gold = snap.playersGold[0];
      state.players[1].gold = snap.playersGold[1];
    }
    if (Array.isArray(snap.playersReady) && state.players) {
      state.players[0].ready = !!snap.playersReady[0];
      state.players[1].ready = !!snap.playersReady[1];
    }
    if (Array.isArray(snap.towerAngles)) {
      for (const [id, angle, recoil] of snap.towerAngles) {
        const t = state.towers.find((tw) => tw.id === id);
        if (t) {
          t.angle = angle;
          t.recoil = recoil;
        }
      }
    }
  }

  if (typeof snap.phase === 'string') state.phase = snap.phase;
  if (typeof snap.waveIndex === 'number') state.waveIndex = snap.waveIndex;
  if (typeof snap.waveTotalEnemies === 'number') state.waveTotalEnemies = snap.waveTotalEnemies;
  if (typeof snap.spawnQueueLen === 'number') {
    state.spawnQueue = new Array(snap.spawnQueueLen);
  }
  if (typeof snap.coreHp === 'number') state.coreHp = snap.coreHp;
  if (typeof snap.speed === 'number') state.speed = snap.speed;
  if (typeof snap.prepTimeRemaining === 'number') state.prepTimeRemaining = snap.prepTimeRemaining;
  if (typeof snap.coopBlockTurnIndex === 'number') state.coopBlockTurnIndex = snap.coopBlockTurnIndex;
  if (Array.isArray(snap.enemies)) {
    state.enemies = snap.enemies.map((e) => {
      const def = ENEMIES[e.type] || {};
      return {
        ...e,
        name: e.name ?? def.name ?? e.type,
        icon: e.icon ?? def.icon ?? '👾',
        color: e.color ?? def.color ?? '#c92238',
        scale: e.scale ?? def.scale ?? 1,
        isBoss: e.isBoss ?? !!def.isBoss,
        dead: false,
        reachedCore: false,
      };
    });
  }
  if (Array.isArray(snap.projectiles)) state.projectiles = snap.projectiles.map((p) => ({ ...p, done: false }));

  syncLocalPlayerView(state, localPlayerIndex);
  return { gridChanged, towersChanged };
}

export function drainEvents(state) {
  if (state.events.length === 0) return [];
  const out = state.events;
  state.events = [];
  return out;
}
