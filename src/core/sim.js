// Drop Defence v3.0 — Headless deterministic core simulation (M1.3 Outdoor Storybook)
import {
  CELL,
  ENEMIES,
  M1_WAVES,
  MAP_PRESETS,
  PREP_CARDS_PER_ROUND,
  PREP_TIMER_COOP_SEC,
  PREP_TIMER_SOLO_SEC,
  TETROMINOES,
  TETROMINO_KEYS,
  TOWERS,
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
  if (state.phase === 'prep') {
    const total = getWaveTotalEnemies(state.waves[state.waveIndex]);
    return { remaining: total, total };
  }
  return {
    remaining: state.enemies.length + state.spawnQueue.length,
    total: state.waveTotalEnemies,
  };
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
    obstacles: obstacles.map((o) => ({ ...o })),
    obstacleKindGrid,
    towerGrid,
    coreCells,
    spawns: spawns.map((s) => ({ ...s })),
    distanceField,
    spawnPaths,
    totalPathLength: sumSpawnDistances(spawns, distanceField, cols),

    phase: 'prep', // 'prep' | 'combat' | 'victory' | 'defeat'
    waveIndex: 0, // 0-based index into M1_WAVES
    waves: M1_WAVES,
    waveTotalEnemies: getWaveTotalEnemies(M1_WAVES[0]),
    gold: startingGold,
    coreHp: startingHp,
    maxCoreHp: startingHp,
    speed: 1,
    elapsed: 0,

    prepTimeLimit,
    prepTimeRemaining: prepTimeLimit,
    blocksPerRound: PREP_CARDS_PER_ROUND,
    blocksPlacedThisRound: 0,
    coopBlockTurnIndex: 0,

    hand: [],
    nextCardUid: 1,
    selectedHandIndex: 0,
    rotation: 0, // 0..3
    tool: 'block', // 'block' | 'tower'
    selectedTowerType: 'arrow',

    spawnQueue: [],
    spawnRoundRobin: 0,
    nextEntityId: 1,
    enemies: [],
    towers: [],
    projectiles: [],
    events: [],
  };

  drawPrepHand(state, PREP_CARDS_PER_ROUND);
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
      reason: '戰鬥中無法投放方塊，守完本波後重抽 3 件',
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
      reason: '本回合 3 件方塊已用完',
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

export function selectHandCard(state, index) {
  if (index >= 0 && index < state.hand.length) {
    state.selectedHandIndex = index;
    state.tool = 'block';
  }
}

export function setTool(state, tool) {
  state.tool = tool === 'tower' ? 'tower' : 'block';
}

export function placeSelectedBlock(state, anchorCol, anchorRow) {
  if (state.phase === 'victory' || state.phase === 'defeat') {
    return { ok: false, reason: '遊戲已結束' };
  }
  if (state.phase !== 'prep') {
    return { ok: false, reason: '戰鬥中無法投放方塊，守完本波後重抽 3 件' };
  }
  if (state.hand.length === 0) {
    return { ok: false, reason: '本回合 3 件方塊已用完' };
  }

  const card = getSelectedCard(state);
  if (!card) return { ok: false, reason: '本回合 3 件方塊已用完' };

  const preview = previewSelectedBlock(state, anchorCol, anchorRow);
  if (!preview.ok) return preview;

  for (const c of preview.cells) {
    state.grid[cellIndex(c.col, c.row, state.cols)] = CELL.WALL;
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

  // Consume card without refilling (strictly 3 cards per prep round)
  const placedShapeId = card.shapeId;
  state.hand.splice(state.selectedHandIndex, 1);
  state.blocksPlacedThisRound += 1;
  if (state.mode === 'coop') {
    state.coopBlockTurnIndex = 1 - state.coopBlockTurnIndex;
  }
  state.selectedHandIndex = Math.min(state.selectedHandIndex, Math.max(0, state.hand.length - 1));
  if (state.hand.length === 0) {
    state.tool = 'tower';
  }

  state.events.push({
    type: 'block_placed',
    shapeId: placedShapeId,
    cells: preview.cells,
    delta: preview.delta,
    color: preview.color,
    remaining: state.hand.length,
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

export function canPlaceTower(state, col, row, towerType = 'arrow') {
  const def = TOWERS[towerType];
  if (!def) return { ok: false, reason: '未知防禦塔' };
  if (col < 0 || col >= state.cols || row < 0 || row >= state.rows) {
    return { ok: false, reason: '超出地圖邊界' };
  }
  const idx = cellIndex(col, row, state.cols);
  const cellVal = state.grid[idx];
  // No bonus pedestals — towers strictly mount on placed tetromino walls
  if (cellVal !== CELL.WALL) {
    return { ok: false, reason: '防禦塔必須建造在已放置的方塊石牆頂端' };
  }
  if (state.towerGrid[idx] !== -1) {
    return { ok: false, reason: '該格已有防禦塔' };
  }
  if (state.gold < def.cost) {
    return { ok: false, reason: `金幣不足（需 ${def.cost}g）` };
  }
  return { ok: true, reason: '', def };
}

export function placeTower(state, col, row, towerType = 'arrow') {
  if (state.phase === 'victory' || state.phase === 'defeat') {
    return { ok: false, reason: '遊戲已結束' };
  }
  const check = canPlaceTower(state, col, row, towerType);
  if (!check.ok) return check;

  const { def } = check;
  const idx = cellIndex(col, row, state.cols);

  const tower = {
    id: state.nextEntityId++,
    type: def.id,
    col,
    row,
    level: 1,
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

  state.gold -= def.cost;
  state.towerGrid[idx] = tower.id;
  state.towers.push(tower);
  state.events.push({ type: 'tower_placed', tower });
  return { ok: true, tower };
}

export function startNextWave(state) {
  if (state.phase !== 'prep') return { ok: false, reason: '波次進行中' };
  if (state.waveIndex >= state.waves.length) return { ok: false, reason: '已完成所有波次' };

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
    totalEnemies: queue.length,
  });
  return { ok: true, discarded, totalEnemies: queue.length };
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

export function spawnEnemyAt(state, type, spawnIndex = null) {
  const def = ENEMIES[type];
  if (!def) return null;
  const idx = spawnIndex !== null ? spawnIndex : (state.spawnRoundRobin++ % state.spawns.length);
  const spawn = state.spawns[idx];
  const path = tracePath(state.distanceField, state.cols, state.rows, spawn.col, spawn.row);
  const waypoints = path ? path.slice(1) : [];
  const heading = waypoints.length > 0
    ? Math.atan2(waypoints[0].col - spawn.col, waypoints[0].row - spawn.row)
    : 0;
  const hpMult = 1 + state.waveIndex * 0.14;

  const enemy = {
    id: state.nextEntityId++,
    type: def.id,
    x: spawn.col,
    z: spawn.row,
    heading,
    hp: Math.round(def.hp * hpMult),
    maxHp: Math.round(def.hp * hpMult),
    speed: def.speed,
    armor: def.armor,
    bounty: def.bounty,
    coreDamage: def.coreDamage,
    color: def.color,
    scale: def.scale,
    waypoints,
    remainingPathDist: 0,
    travelled: 0,
    hitFlash: 0,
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
export function selectTarget(tower, enemies) {
  const rangeSq = tower.range * tower.range;
  let best = null;
  let bestScore = Infinity;

  for (const e of enemies) {
    if (e.dead || e.reachedCore) continue;
    const dx = e.x - tower.col;
    const dz = e.z - tower.row;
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

/**
 * Advance simulation by rawDt seconds.
 * Prep countdown ticks in REAL TIME (not scaled by state.speed).
 * Combat movement/attacks scale by state.speed with corner carry-over.
 */
export function stepSimulation(state, rawDt) {
  if (state.phase === 'victory' || state.phase === 'defeat') return;
  const clamped = Math.min(Math.max(rawDt, 0), 0.1);

  if (state.phase === 'prep') {
    state.elapsed += clamped;
    for (const t of state.towers) {
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - clamped * 5);
    }
    state.prepTimeRemaining = Math.max(0, state.prepTimeRemaining - clamped);
    if (state.prepTimeRemaining <= 0) {
      state.events.push({ type: 'prep_timeout', wave: state.waveIndex + 1 });
      startNextWave(state);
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

  // 2. Move enemies with corner carry-over and heading tracking
  for (const e of state.enemies) {
    if (e.dead || e.reachedCore) continue;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

    let budget = e.speed * dt;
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
    if (t.cooldown > 0) t.cooldown = Math.max(0, t.cooldown - dt);
    if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 5);

    const target = selectTarget(t, state.enemies);
    if (target) {
      t.angle = Math.atan2(target.x - t.col, target.z - t.row);
      if (t.cooldown <= 0) {
        t.cooldown = 1 / t.fireRate;
        t.recoil = 1;
        state.projectiles.push({
          id: state.nextEntityId++,
          x: t.col,
          y: t.elevation + 0.72,
          z: t.row,
          targetId: target.id,
          lastX: target.x,
          lastZ: target.z,
          speed: t.projectileSpeed,
          damage: t.damage,
          done: false,
        });
        state.events.push({ type: 'tower_shot', tower: t });
      }
    }
  }

  // 4. Advance projectiles
  for (const p of state.projectiles) {
    if (p.done) continue;
    const target = state.enemies.find((e) => e.id === p.targetId && !e.dead && !e.reachedCore);
    if (target) {
      p.lastX = target.x;
      p.lastZ = target.z;
    }
    const dx = p.lastX - p.x;
    const dz = p.lastZ - p.z;
    const dist = Math.hypot(dx, dz);
    const step = p.speed * dt;
    if (dist <= step + 0.15) {
      p.done = true;
      if (target) {
        const dealt = Math.max(1, Math.round(p.damage * (1 - target.armor)));
        target.hp -= dealt;
        target.hitFlash = 0.14;
        state.events.push({ type: 'enemy_hit', x: target.x, z: target.z, damage: dealt });
        if (target.hp <= 0) {
          target.dead = true;
          state.gold += target.bounty;
          state.events.push({ type: 'enemy_killed', enemy: target, bounty: target.bounty });
        }
      }
    } else {
      const inv = 1 / dist;
      p.x += dx * inv * step;
      p.z += dz * inv * step;
    }
  }

  // 5. Compact dead/finished lists
  state.enemies = state.enemies.filter((e) => !e.dead && !e.reachedCore);
  state.projectiles = state.projectiles.filter((p) => !p.done);

  // 6. Check wave clear
  if (state.phase === 'combat' && state.spawnQueue.length === 0 && state.enemies.length === 0) {
    const wave = state.waves[state.waveIndex];
    state.gold += wave.clearBonus;
    state.events.push({ type: 'wave_cleared', wave: state.waveIndex + 1, bonus: wave.clearBonus });
    state.waveIndex += 1;
    if (state.waveIndex >= state.waves.length) {
      state.phase = 'victory';
      state.events.push({ type: 'victory' });
    } else {
      state.phase = 'prep';
      drawPrepHand(state, PREP_CARDS_PER_ROUND);
      state.waveTotalEnemies = getWaveTotalEnemies(state.waves[state.waveIndex]);
      state.prepTimeRemaining = state.prepTimeLimit;
      state.tool = 'block';
      state.events.push({
        type: 'prep_started',
        wave: state.waveIndex + 1,
        cards: state.hand.length,
        timer: state.prepTimeRemaining,
      });
    }
  }
}

export function drainEvents(state) {
  if (state.events.length === 0) return [];
  const out = state.events;
  state.events = [];
  return out;
}
