import assert from 'node:assert/strict';
import {
  CELL,
  ENEMIES,
  GAME_VERSION,
  M1_WAVES,
  MAX_TOWER_LEVEL,
  PREP_CARDS_PER_ROUND,
  PREP_TIMER_COOP_SEC,
  PREP_TIMER_SOLO_SEC,
  RUNE_KEYS,
  SELL_REFUND_RATE,
  TETROMINOES,
  TETROMINO_KEYS,
  TOWER_KEYS,
  TOWERS,
  WAVES,
  rotateOffsets,
} from '../src/core/constants.js';
import { cellIndex, computeDistanceField, tracePath, validateBlockPlacement } from '../src/core/pathfinding.js';
import {
  applyDamageToEnemy,
  canPlaceTower,
  clearTool,
  computeEnemyWaveStats,
  computeTowerStats,
  createGameState,
  cycleTowerTargeting,
  drainEvents,
  getActiveBoss,
  getNextWaveSummary,
  getTowerAtCell,
  getWaveEnemyCounts,
  getWaveTotalEnemies,
  grantRune,
  pickReward,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  selectHandCard,
  selectTarget,
  sellTower,
  setSelectedTowerType,
  socketRune,
  spawnEnemyAt,
  startNextWave,
  stepSimulation,
  unsocketRune,
  upgradeTower,
} from '../src/core/sim.js';

// 1. Map orientation, real tree/rock obstacles, NO bonus pedestals, 100s/60s timers
{
  const solo = createGameState({ preset: 'solo', seed: 101 });
  assert.ok(solo.spawns.every((s) => s.row === 0), 'All solo spawns must sit on North edge (row 0)');
  assert.ok(solo.coreCells.every((c) => c.row >= solo.rows - 3), 'All solo core cells (Castle) must sit on South side');
  assert.equal(solo.prepTimeLimit, PREP_TIMER_SOLO_SEC);
  assert.equal(solo.prepTimeRemaining, PREP_TIMER_SOLO_SEC);
  assert.equal(solo.hand.length, PREP_CARDS_PER_ROUND);
  assert.equal(solo.bonusGrid, undefined, 'Bonus pedestals must be removed');
  assert.ok(solo.obstacles.some((o) => o.kind === 'tree'), 'Solo map must have real tree obstacles');
  assert.ok(solo.obstacles.some((o) => o.kind === 'rock'), 'Solo map must have real rock obstacles');
  for (const o of solo.obstacles) {
    assert.equal(solo.grid[cellIndex(o.col, o.row, solo.cols)], CELL.OBSTACLE);
  }
  assert.ok(solo.totalPathLength >= 28, `Initial solo path should stay open and balanced (got ${solo.totalPathLength})`);

  const coop = createGameState({ preset: 'coop', seed: 202 });
  assert.ok(coop.spawns.every((s) => s.row === 0), 'All coop spawns must sit on North edge (row 0)');
  assert.ok(coop.coreCells.every((c) => c.row >= coop.rows - 3), 'All coop core cells must sit on South side');
  assert.equal(coop.prepTimeLimit, PREP_TIMER_COOP_SEC);
  assert.equal(coop.prepTimeRemaining, PREP_TIMER_COOP_SEC);
  assert.equal(coop.hand.length, PREP_CARDS_PER_ROUND);
  assert.equal(coop.bonusGrid, undefined);
  assert.ok(coop.obstacles.some((o) => o.kind === 'tree'));
  assert.ok(coop.obstacles.some((o) => o.kind === 'rock'));
  console.log(`PASS: North->South Castle map, real tree/rock obstacles, zero pedestals (solo path=${solo.totalPathLength})`);
}

// 2. Every tetromino has its own unique 3-tone color palette
{
  const mainColors = TETROMINO_KEYS.map((k) => TETROMINOES[k].color.toLowerCase());
  const capColors = TETROMINO_KEYS.map((k) => TETROMINOES[k].capColor.toLowerCase());
  const baseColors = TETROMINO_KEYS.map((k) => TETROMINOES[k].baseColor.toLowerCase());
  assert.equal(new Set(mainColors).size, 7, 'All 7 tetrominoes must have unique main colors');
  assert.equal(new Set(capColors).size, 7, 'All 7 tetrominoes must have unique cap colors');
  assert.equal(new Set(baseColors).size, 7, 'All 7 tetrominoes must have unique base colors');
  const expectedLabels = { I: 'I形', O: '方形', T: 'T形', S: 'S形', Z: 'Z形', J: 'L形', L: 'L形' };
  for (const k of TETROMINO_KEYS) {
    assert.equal(TETROMINOES[k].label, expectedLabels[k], `Tetromino ${k} must have Chinese label ${expectedLabels[k]}`);
  }
  console.log('PASS: all 7 tetrominoes have distinct unique colors & Chinese shape labels');
}

// 3. Rotation normalizes offsets to start at (0,0) bounding box
{
  const iRot = rotateOffsets(TETROMINOES.I.cells, 1);
  assert.equal(iRot.length, 4);
  const xs = iRot.map(([x]) => x);
  const ys = iRot.map(([, y]) => y);
  assert.equal(Math.min(...xs), 0);
  assert.equal(Math.min(...ys), 0);
  assert.equal([...new Set(xs)].length, 1);
  assert.equal([...new Set(ys)].length, 4);
  console.log('PASS: tetromino rotation normalization');
}

// 4. Real tree & rock obstacles reject both block placement and tower placement
{
  const state = createGameState({ preset: 'solo', seed: 33 });
  const treeObs = state.obstacles.find((o) => o.kind === 'tree');
  const rockObs = state.obstacles.find((o) => o.kind === 'rock');

  const blockOnTree = validateBlockPlacement(state, [{ col: treeObs.col, row: treeObs.row }]);
  const blockOnRock = validateBlockPlacement(state, [{ col: rockObs.col, row: rockObs.row }]);
  assert.equal(blockOnTree.ok, false, 'Cannot place wall on real tree obstacle');
  assert.equal(blockOnRock.ok, false, 'Cannot place wall on real rock obstacle');

  assert.equal(placeTower(state, treeObs.col, treeObs.row, 'arrow').ok, false, 'Cannot place tower on tree');
  assert.equal(placeTower(state, rockObs.col, rockObs.row, 'arrow').ok, false, 'Cannot place tower on rock');
  assert.equal(placeTower(state, 3, 3, 'arrow').ok, false, 'Cannot place tower on flat empty meadow');

  state.grid[cellIndex(7, 7, state.cols)] = CELL.WALL;
  const onWall = placeTower(state, 7, 7, 'arrow');
  assert.equal(onWall.ok, true);
  assert.equal(onWall.tower.range, TOWERS.arrow.range, 'Tower range must strictly match base config without pedestals');
  assert.equal(onWall.tower.elevation, 0.88);
  console.log('PASS: real tree/rock obstacles block building & towers only mount on walls with exact range');
}

// 5. Wave counts & accurate remaining/total enemy counter
{
  assert.equal(getWaveTotalEnemies(WAVES[0]), 24, 'Wave 1 should have 24 enemies');
  assert.equal(getWaveTotalEnemies(WAVES[1]), 34, 'Wave 2 should have 34 enemies');
  assert.equal(M1_WAVES, WAVES, 'M1_WAVES alias should point to WAVES');

  const state = createGameState({ preset: 'solo', seed: 44 });
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 24, total: 24 });
  const started = startNextWave(state);
  assert.equal(started.totalEnemies, 24);
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 24, total: 24 });

  for (let i = 0; i < 60; i++) {
    stepSimulation(state, 1 / 60);
    if (state.enemies.length > 0) break;
  }
  assert.ok(state.enemies.length > 0);
  state.enemies.shift();
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 23, total: 24 });
  console.log('PASS: monster counts & accurate remaining/total tracking');
}

// 6. Placing a wall lengthens path and consumes card WITHOUT refilling
{
  const state = createGameState({ preset: 'solo', seed: 42 });
  state.hand = [
    { uid: 1, shapeId: 'I' },
    { uid: 2, shapeId: 'T' },
    { uid: 3, shapeId: 'L' },
  ];
  for (let c = 0; c <= 5; c++) {
    state.grid[cellIndex(c, 4, state.cols)] = CELL.WALL;
  }
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);
  const beforeLen = state.distanceField[cellIndex(state.spawns[0].col, state.spawns[0].row, state.cols)]
    + state.distanceField[cellIndex(state.spawns[1].col, state.spawns[1].row, state.cols)];
  state.totalPathLength = beforeLen;

  state.selectedHandIndex = 0;
  state.rotation = 0;
  const preview = previewSelectedBlock(state, 6, 4);
  assert.equal(preview.ok, true, `Expected legal placement, got: ${preview.reason}`);
  assert.ok(preview.delta > 0, `Extending barrier across core approach should lengthen path (delta=${preview.delta})`);

  const placed = placeSelectedBlock(state, 6, 4);
  assert.equal(placed.ok, true);
  assert.equal(placed.shapeId, 'I');
  assert.equal(state.totalPathLength, preview.nextDist);
  assert.equal(state.hand.length, 2);
  console.log(`PASS: wall placement lengthens maze (${beforeLen} -> ${placed.nextDist}) & emits shapeId`);
}

// 7. Strictly 3 blocks per round limit + coop turn toggle
{
  const state = createGameState({ preset: 'coop', seed: 55 });
  state.hand = [
    { uid: 1, shapeId: 'O' },
    { uid: 2, shapeId: 'O' },
    { uid: 3, shapeId: 'O' },
  ];
  assert.equal(state.coopBlockTurnIndex, 0);
  assert.equal(placeSelectedBlock(state, 0, 3).ok, true);
  assert.equal(state.coopBlockTurnIndex, 1);
  assert.equal(placeSelectedBlock(state, 0, 6).ok, true);
  assert.equal(state.coopBlockTurnIndex, 0);
  assert.equal(placeSelectedBlock(state, 12, 3).ok, true);
  assert.equal(state.coopBlockTurnIndex, 1);
  assert.equal(state.hand.length, 0);
  assert.equal(state.tool, 'none');

  const fourth = placeSelectedBlock(state, 5, 5);
  assert.equal(fourth.ok, false);
  assert.match(fourth.reason, /已用完/);
  console.log('PASS: 3-block round limit enforced & coop turn index alternates');
}

// 8. Starting wave early destroys unused cards and blocks placement during combat
{
  const state = createGameState({ preset: 'solo', seed: 77 });
  assert.equal(placeSelectedBlock(state, 3, 3).ok, true);
  assert.equal(state.hand.length, 2);
  drainEvents(state);

  const started = startNextWave(state);
  assert.equal(started.ok, true);
  assert.equal(started.discarded, 2);
  assert.equal(state.hand.length, 0);
  assert.ok(drainEvents(state).some((e) => e.type === 'cards_discarded' && e.count === 2));

  const midCombat = placeSelectedBlock(state, 8, 4);
  assert.equal(midCombat.ok, false);
  assert.match(midCombat.reason, /戰鬥中/);
  console.log('PASS: unused cards destroyed on wave start & combat blocks placement');
}

// 9. Prep countdown timer ticks in REAL TIME (ignores speed=2) and auto-starts wave at 0
{
  const solo = createGameState({ preset: 'solo', seed: 88 });
  solo.speed = 2;
  stepSimulation(solo, 0.1);
  assert.ok(Math.abs(solo.prepTimeRemaining - 99.9) < 1e-4);

  for (let i = 0; i < 1005; i++) {
    stepSimulation(solo, 0.1);
    if (solo.phase === 'combat') break;
  }
  assert.equal(solo.phase, 'combat');
  assert.equal(solo.hand.length, 0);
  assert.ok(drainEvents(solo).some((e) => e.type === 'prep_timeout'));

  const coop = createGameState({ preset: 'coop', seed: 89 });
  assert.equal(coop.prepTimeRemaining, 60);
  for (let i = 0; i < 605; i++) {
    stepSimulation(coop, 0.1);
    if (coop.phase === 'combat') break;
  }
  assert.equal(coop.phase, 'combat');
  console.log('PASS: real-time prep countdown timer (solo 100s / coop 60s) & timeout auto-start');
}

// 10. Anti-blocking: refuse sealing off a North spawn point completely
{
  const state = createGameState({ preset: 'solo', seed: 7 });
  const nw = state.spawns[0];
  state.grid[cellIndex(nw.col - 1, nw.row, state.cols)] = CELL.WALL;
  state.grid[cellIndex(nw.col + 1, nw.row, state.cols)] = CELL.WALL;
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);

  const res = validateBlockPlacement(state, [{ col: nw.col, row: nw.row + 1 }]);
  assert.equal(res.ok, false);
  assert.match(res.reason, /封死/);
  console.log('PASS: anti-blocking refuses sealing off a North spawn');
}

// 11. Anti-blocking: refuse trapping or crushing an active enemy
{
  const state = createGameState({ preset: 'solo', seed: 9 });
  const enemy = spawnEnemyAt(state, 'grunt', 0);
  enemy.x = 3;
  enemy.z = 2;
  state.grid[cellIndex(3, 1, state.cols)] = CELL.WALL;
  state.grid[cellIndex(2, 2, state.cols)] = CELL.WALL;
  state.grid[cellIndex(4, 2, state.cols)] = CELL.WALL;
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);

  const trapRes = validateBlockPlacement(state, [{ col: 3, row: 3 }]);
  assert.equal(trapRes.ok, false);
  assert.match(trapRes.reason, /困在/);

  const crushRes = validateBlockPlacement(state, [{ col: 3, row: 2 }]);
  assert.equal(crushRes.ok, false);
  console.log('PASS: anti-blocking refuses trapping or crushing active enemies');
}

// 12. Fast enemy (speed x10) keeps corner travel time within 1 tick of path_length / speed
{
  const state = createGameState({ preset: 'solo', seed: 11 });
  const walls = [
    [0, 3], [1, 3], [2, 3], [3, 3], [4, 3],
    [4, 6], [5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6],
  ];
  for (const [c, r] of walls) {
    state.grid[cellIndex(c, r, state.cols)] = CELL.WALL;
  }
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);
  const path = tracePath(state.distanceField, state.cols, state.rows, state.spawns[0].col, state.spawns[0].row);
  assert.ok(path && path.length > 10);

  const enemy = spawnEnemyAt(state, 'runner', 0);
  enemy.speed = enemy.speed * 10;
  enemy.waypoints = path.slice(1);
  const expectedTime = (path.length - 1) / enemy.speed;

  state.phase = 'combat';
  const tickDt = 1 / 60;
  let elapsed = 0;
  for (let i = 0; i < 600; i++) {
    stepSimulation(state, tickDt);
    elapsed += tickDt;
    if (enemy.reachedCore || state.enemies.length === 0) break;
  }
  assert.ok(enemy.reachedCore);
  assert.ok(Math.abs(elapsed - expectedTime) <= tickDt + 1e-6);
  console.log(`PASS: fast enemy corner carry-over (${elapsed.toFixed(4)}s vs expected ${expectedTime.toFixed(4)}s)`);
}

// 13. Targeting 'first', full Wave 1 clear -> 'reward' (3 choices, paused timer) -> pickReward -> Wave 2 'prep'
{
  const tower = { col: 5, row: 5, range: 5, targeting: 'first' };
  const closeButBehind = { id: 1, x: 5.2, z: 5.1, hp: 100, remainingPathDist: 10, dead: false, reachedCore: false };
  const farButFirst = { id: 2, x: 9.0, z: 5.0, hp: 50, remainingPathDist: 2, dead: false, reachedCore: false };
  assert.equal(selectTarget(tower, [closeButBehind, farButFirst])?.id, 2);

  const state = createGameState({ preset: 'solo', seed: 21 });
  for (const [c, r] of [[3, 2], [10, 2], [4, 7], [9, 7]]) {
    state.grid[cellIndex(c, r, state.cols)] = CELL.WALL;
    assert.equal(placeTower(state, c, r, 'arrow').ok, true);
  }
  assert.equal(state.gold, 0);
  assert.equal(startNextWave(state).ok, true);

  for (let i = 0; i < 60 * 45; i++) {
    stepSimulation(state, 1 / 60);
    if (state.phase !== 'combat') break;
  }
  assert.equal(state.phase, 'reward', 'Clearing Wave 1 should offer 3-pick-1 reward');
  assert.equal(state.waveIndex, 1);
  assert.equal(state.pendingRewards.length, 3, 'Must offer exactly 3 rewards');
  assert.ok(state.pendingRewards.some((r) => r.kind === 'rune'), 'Odd cleared wave must guarantee at least 1 rune choice');

  // Reward phase must pause prep countdown timer
  const pausedBefore = state.prepTimeRemaining;
  stepSimulation(state, 0.1);
  assert.equal(state.prepTimeRemaining, pausedBefore, 'Prep timer must stay paused during reward choice');

  const picked = pickReward(state, 0);
  assert.equal(picked.ok, true);
  assert.equal(state.phase, 'prep');
  assert.ok(state.hand.length >= 3, 'Picking reward transitions to Wave 2 prep with fresh hand');
  assert.equal(state.prepTimeRemaining, PREP_TIMER_SOLO_SEC);
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 34, total: 34 });
  console.log(`PASS: targeting 'first' & Wave 1 clear -> reward(3 choices, rune guaranteed) -> Wave 2 prep (gold=${state.gold})`);
}

// 14. M2 metadata: version 3.0.0-m2.0, 5 towers, 4 runes, 12 waves, Wave 6 Elite & Wave 12 Boss
{
  assert.equal(GAME_VERSION, '3.0.0-m2.0');
  assert.deepEqual(TOWER_KEYS, ['arrow', 'frost', 'flame', 'arcane', 'mortar']);
  assert.deepEqual(RUNE_KEYS, ['ember', 'sunder', 'chain', 'bounty']);
  assert.equal(WAVES.length, 12, 'M2 must have 12 waves');
  assert.ok(WAVES[5].groups.some((g) => g.type === 'boss_elite'), 'Wave 6 must include boss_elite');
  assert.ok(WAVES[11].groups.some((g) => g.type === 'boss'), 'Wave 12 must include final boss');
  assert.equal(TOWERS.mortar.footprint, 2);

  const state = createGameState({ preset: 'solo', seed: 100 });
  state.waveIndex = 5;
  const w6Summary = getNextWaveSummary(state);
  assert.equal(w6Summary.isBossWave, true);
  assert.equal(w6Summary.waveNumber, 6);
  const elite = spawnEnemyAt(state, 'boss_elite', 0);
  assert.equal(getActiveBoss(state)?.id, elite.id);
  console.log('PASS: M2 constants (version, 5 towers, 4 runes, 12 waves, Boss Wave 6 & 12)');
}

// 15. 2x2 mortar placement, footprint occupancy across different tetrominoes, centering & sell cleanup
{
  const state = createGameState({ preset: 'solo', seed: 120 });
  state.gold = 500;
  // Single wall cannot fit mortar
  state.grid[cellIndex(4, 4, state.cols)] = CELL.WALL;
  assert.equal(canPlaceTower(state, 4, 4, 'mortar').ok, false);
  // 3 of 4 wall cells still rejected
  state.grid[cellIndex(5, 4, state.cols)] = CELL.WALL;
  state.grid[cellIndex(4, 5, state.cols)] = CELL.WALL;
  assert.equal(canPlaceTower(state, 4, 4, 'mortar').ok, false);
  // Completing the 2x2 platform allows mortar placement regardless of block origin
  state.grid[cellIndex(5, 5, state.cols)] = CELL.WALL;
  const check = canPlaceTower(state, 4, 4, 'mortar');
  assert.equal(check.ok, true);
  assert.equal(check.centerX, 4.5);
  assert.equal(check.centerZ, 4.5);
  assert.equal(check.cells.length, 4);

  const placed = placeTower(state, 4, 4, 'mortar');
  assert.equal(placed.ok, true);
  for (const [c, r] of [[4, 4], [5, 4], [4, 5], [5, 5]]) {
    assert.equal(getTowerAtCell(state, c, r)?.id, placed.tower.id, `Mortar must occupy (${c},${r})`);
  }
  assert.equal(placeTower(state, 5, 5, 'arrow').ok, false, 'Cannot build on occupied mortar cell');

  const sold = sellTower(state, placed.tower.id);
  assert.equal(sold.ok, true);
  assert.equal(sold.refund, Math.round(TOWERS.mortar.cost * SELL_REFUND_RATE));
  for (const [c, r] of [[4, 4], [5, 4], [4, 5], [5, 5]]) {
    assert.equal(getTowerAtCell(state, c, r), null, `Mortar sell must free (${c},${r})`);
  }
  console.log('PASS: 2x2 mortar footprint validation, occupancy, centering & sell cleanup');
}

// 16. Upgrades Lv.1 -> Lv.2 -> Lv.3, max refusal, 70% refund of totalInvested & targeting cycling
{
  const state = createGameState({ preset: 'solo', seed: 130 });
  state.gold = 500;
  state.grid[cellIndex(6, 7, state.cols)] = CELL.WALL;
  const { tower } = placeTower(state, 6, 7, 'arcane');
  const s1 = computeTowerStats(state, tower);
  assert.equal(tower.level, 1);

  const up2 = upgradeTower(state, tower.id);
  assert.equal(up2.ok, true);
  assert.equal(tower.level, 2);
  const s2 = computeTowerStats(state, tower);
  assert.ok(s2.damage > s1.damage && s2.range > s1.range);

  const up3 = upgradeTower(state, tower.id);
  assert.equal(up3.ok, true);
  assert.equal(tower.level, MAX_TOWER_LEVEL);
  const s3 = computeTowerStats(state, tower);
  assert.ok(s3.damage > s2.damage && s3.upgradeCost === null);

  assert.equal(upgradeTower(state, tower.id).ok, false, 'Cannot upgrade past Lv.3');

  // Targeting cycles strongest -> closest -> first -> strongest (arcane starts on strongest)
  assert.equal(tower.targeting, 'strongest');
  assert.equal(cycleTowerTargeting(state, tower.id).targeting, 'closest');
  assert.equal(cycleTowerTargeting(state, tower.id).targeting, 'first');
  assert.equal(cycleTowerTargeting(state, tower.id).targeting, 'strongest');

  const expectedRefund = Math.round(tower.totalInvested * SELL_REFUND_RATE);
  const sold = sellTower(state, tower.id);
  assert.equal(sold.refund, expectedRefund);
  console.log(`PASS: tower Lv.1-3 upgrades, targeting cycling & 70% total refund (${expectedRefund}g)`);
}

// 17. Per-tower rune socketing, swapping, unsocketing & auto-return on sell
{
  const state = createGameState({ preset: 'solo', seed: 140 });
  state.gold = 300;
  state.grid[cellIndex(5, 7, state.cols)] = CELL.WALL;
  const { tower } = placeTower(state, 5, 7, 'arrow');
  const r1 = grantRune(state, 'chain');
  const r2 = grantRune(state, 'ember');
  assert.equal(state.runeInventory.length, 2);

  assert.equal(socketRune(state, tower.id, r1.uid).ok, true);
  assert.equal(tower.rune.uid, r1.uid);
  assert.equal(state.runeInventory.length, 1);
  assert.equal(computeTowerStats(state, tower).chainCount, 2);

  // Swap returns r1 to inventory and sockets r2
  assert.equal(socketRune(state, tower.id, r2.uid).ok, true);
  assert.equal(tower.rune.uid, r2.uid);
  assert.ok(state.runeInventory.some((r) => r.uid === r1.uid));
  assert.ok(computeTowerStats(state, tower).burnDps > 0);

  // Sell returns socketed rune r2 automatically
  const sold = sellTower(state, tower.id);
  assert.equal(sold.returnedRune.uid, r2.uid);
  assert.equal(state.runeInventory.length, 2);

  // Unsocket check on fresh tower
  state.grid[cellIndex(5, 7, state.cols)] = CELL.WALL;
  const { tower: t2 } = placeTower(state, 5, 7, 'frost');
  socketRune(state, t2.id, r1.uid);
  assert.ok(computeTowerStats(state, t2).splashRadius > TOWERS.frost.splashRadius, 'Chain rune must boost splash radius on AoE towers');
  assert.equal(unsocketRune(state, t2.id).ok, true);
  assert.equal(t2.rune, null);
  assert.equal(state.runeInventory.length, 2);
  console.log('PASS: per-tower rune socket/swap/unsocket & auto-return on sell');
}

// 18. Combat effects: frost slow (boss maxSlow cap), burn anti-heal on healer, armor pierce, sunder, bounty, chain bounce
{
  const state = createGameState({ preset: 'solo', seed: 150 });
  state.phase = 'combat';

  // Armored damage: arcane pierces 85%, arrow does not
  const arm1 = spawnEnemyAt(state, 'armored', 0);
  const arm2 = spawnEnemyAt(state, 'armored', 0);
  const arrowDmg = applyDamageToEnemy(state, arm1, 30, { armorPierce: 0 });
  const arcaneDmg = applyDamageToEnemy(state, arm2, 30, { armorPierce: TOWERS.arcane.armorPierce });
  assert.ok(arcaneDmg > arrowDmg * 1.5, `Arcane pierce should massively outperform vs armored (${arcaneDmg} vs ${arrowDmg})`);

  // Sunder shreds armor & boosts damage
  const arm3 = spawnEnemyAt(state, 'armored', 0);
  const sunderDmg = applyDamageToEnemy(state, arm3, 30, { applySunder: true });
  assert.ok(sunderDmg > arrowDmg && arm3.sunderTimer > 0);

  // Bounty rune adds +30% gold on kill
  const victim = spawnEnemyAt(state, 'grunt', 0);
  const goldBefore = state.gold;
  applyDamageToEnemy(state, victim, 999, { applyBountyBrand: true });
  const expectedBounty = victim.bounty + Math.max(2, Math.round(victim.bounty * 0.3));
  assert.equal(state.gold - goldBefore, expectedBounty);

  // Boss caps slow at maxSlow (0.4 for final boss)
  const finalBoss = spawnEnemyAt(state, 'boss', 0);
  applyDamageToEnemy(state, finalBoss, 1, { slowFactor: 0.9, slowDuration: 3.0 });
  assert.equal(finalBoss.slowFactor, ENEMIES.boss.maxSlow, 'Boss must cap slow at maxSlow');

  // Healer pulse reduced 50% when ally is burning
  state.enemies = [];
  const h = spawnEnemyAt(state, 'healer', 0);
  h.x = 5; h.z = 5; h.healCooldown = 0.01;
  const allyNormal = spawnEnemyAt(state, 'armored', 0);
  allyNormal.x = 5.5; allyNormal.z = 5; allyNormal.hp = 20;
  const allyBurn = spawnEnemyAt(state, 'armored', 0);
  allyBurn.x = 5.5; allyBurn.z = 5.2; allyBurn.hp = 20; allyBurn.burnTimer = 2.0; allyBurn.burnDps = 0;
  stepSimulation(state, 0.05);
  const healedNormal = allyNormal.hp - 20;
  const healedBurn = allyBurn.hp - 20;
  assert.ok(healedNormal > 0 && Math.abs(healedBurn - healedNormal * 0.5) < 0.05, `Burn must halve healing (${healedBurn} vs ${healedNormal})`);

  console.log('PASS: pierce, sunder, bounty, boss slow cap & flame anti-heal verified');
}

// 19. Slime splits into 2 slimelets on death & updates waveTotalEnemies
{
  const state = createGameState({ preset: 'solo', seed: 160 });
  state.phase = 'combat';
  state.waveTotalEnemies = 1;
  const slime = spawnEnemyAt(state, 'slime', 0);
  slime.x = 4; slime.z = 4;
  applyDamageToEnemy(state, slime, 999);
  state.enemies = state.enemies.filter((e) => !e.dead);
  assert.equal(state.enemies.length, 2, 'Slime must split into 2 slimelets');
  assert.ok(state.enemies.every((e) => e.type === 'slimelet'));
  assert.equal(state.waveTotalEnemies, 3, 'waveTotalEnemies must increment by split count');
  assert.ok(drainEvents(state).some((e) => e.type === 'enemy_split' && e.count === 2));
  console.log('PASS: slime death split into 2 slimelets & waveTotalEnemies tracking');
}

// 20. Early-call bonus on Wave 2+ manual start vs zero bonus on timeout, plus Wave 12 Victory
{
  const state = createGameState({ preset: 'solo', seed: 170 });
  state.waveIndex = 1;
  state.prepTimeRemaining = 95;
  const g0 = state.gold;
  const manual = startNextWave(state, { isTimeout: false });
  assert.equal(manual.earlyBonus, 15, '95s skipped caps early-call bonus at 15g');
  assert.equal(state.gold - g0, 15);

  const s2 = createGameState({ preset: 'solo', seed: 171 });
  s2.waveIndex = 1;
  s2.prepTimeRemaining = 95;
  const timeout = startNextWave(s2, { isTimeout: true });
  assert.equal(timeout.earlyBonus, 0, 'Timeout auto-start grants 0 early-call bonus');

  // Clearing Wave 12 triggers victory
  s2.waveIndex = 11;
  s2.phase = 'combat';
  s2.spawnQueue = [];
  s2.enemies = [];
  stepSimulation(s2, 1 / 60);
  assert.equal(s2.phase, 'victory');
  console.log('PASS: early-call bonus (cap 15g) & Wave 12 victory transition');
}

// 21. Idle inspect tool ('none') & toggle deselection for both walls and towers
{
  const state = createGameState({ preset: 'solo', seed: 180 });
  assert.equal(state.tool, 'none', 'Game should start in idle inspect mode with no ghost following cursor');

  selectHandCard(state, 1, { toggle: true });
  assert.equal(state.tool, 'block');
  assert.equal(state.selectedHandIndex, 1);

  // Clicking same wall card toggles it off
  selectHandCard(state, 1, { toggle: true });
  assert.equal(state.tool, 'none');

  // Selecting tower type and toggling it off
  setSelectedTowerType(state, 'mortar', { toggle: true });
  assert.equal(state.tool, 'tower');
  assert.equal(state.selectedTowerType, 'mortar');
  setSelectedTowerType(state, 'mortar', { toggle: true });
  assert.equal(state.tool, 'none');

  // Explicit clearTool & clean 'none' reset after reward pick
  setSelectedTowerType(state, 'flame');
  clearTool(state);
  assert.equal(state.tool, 'none');

  state.phase = 'reward';
  state.pendingRewards = [{ id: 'econ_gold', kind: 'gold', amount: 85, title: '王室補給' }];
  setSelectedTowerType(state, 'arrow');
  assert.equal(pickReward(state, 0).ok, true);
  assert.equal(state.tool, 'none', 'After picking reward, tool resets to none (no forced ghost)');
  console.log('PASS: idle inspect tool (none) & toggle deselection for walls and towers');
}

// 22. Combat phase forbids placing NEW towers (1x1 and 2x2) while still allowing upgrades of existing towers
{
  const state = createGameState({ preset: 'solo', seed: 190 });
  state.gold = 500;
  for (const [c, r] of [[4, 4], [5, 4], [4, 5], [5, 5], [8, 4]]) {
    state.grid[cellIndex(c, r, state.cols)] = CELL.WALL;
  }
  const built = placeTower(state, 8, 4, 'arrow');
  assert.equal(built.ok, true, 'Must allow placing tower during prep');

  assert.equal(startNextWave(state).ok, true);
  assert.equal(state.phase, 'combat');

  const tryArrow = placeTower(state, 4, 4, 'arrow');
  assert.equal(tryArrow.ok, false, 'Cannot build new 1x1 tower during combat');
  assert.match(tryArrow.reason, /守城階段/);
  assert.equal(canPlaceTower(state, 4, 4, 'arrow').ok, false);

  const tryMortar = placeTower(state, 4, 4, 'mortar');
  assert.equal(tryMortar.ok, false, 'Cannot build new 2x2 mortar during combat');
  assert.match(tryMortar.reason, /守城階段/);

  const upgraded = upgradeTower(state, built.tower.id);
  assert.equal(upgraded.ok, true, 'Must still allow upgrading already-built towers during combat');
  assert.equal(built.tower.level, 2);
  console.log('PASS: combat forbids new tower placement while permitting upgrades of existing towers');
}

// 23. Multi-stat per-wave enemy scaling (HP, speed & armor all climb from Wave 1 -> Wave 12)
{
  const g1 = computeEnemyWaveStats('grunt', 0);
  const g12 = computeEnemyWaveStats('grunt', 11);
  assert.ok(g12.maxHp > g1.maxHp * 6, `Wave 12 grunt HP must exceed 6x Wave 1 (${g12.maxHp} vs ${g1.maxHp})`);
  assert.ok(g12.speed > g1.speed * 1.2, `Wave 12 grunt speed must exceed 1.2x Wave 1 (${g12.speed} vs ${g1.speed})`);
  assert.ok(g12.armor > g1.armor && g12.armor <= 0.15, `Wave 12 grunt should gain capped light armor (${g12.armor})`);

  const a1 = computeEnemyWaveStats('armored', 0);
  const a12 = computeEnemyWaveStats('armored', 11);
  assert.ok(a12.maxHp > a1.maxHp * 6);
  assert.ok(a12.speed > a1.speed * 1.2);
  assert.ok(a12.armor > a1.armor && a12.armor <= 0.62, `Wave 12 armored should gain capped armor (${a12.armor})`);

  const state = createGameState({ preset: 'solo', seed: 199 });
  state.waveIndex = 11;
  const spawned = spawnEnemyAt(state, 'armored', 0);
  assert.equal(spawned.maxHp, a12.maxHp);
  assert.equal(spawned.speed, a12.speed);
  assert.equal(spawned.armor, a12.armor);
  console.log(`PASS: multi-stat enemy scaling (grunt W1 ${g1.maxHp}hp/${g1.speed}spd/${g1.armor}arm -> W12 ${g12.maxHp}hp/${g12.speed}spd/${g12.armor}arm)`);
}

console.log('ALL CORE TESTS PASSED');
