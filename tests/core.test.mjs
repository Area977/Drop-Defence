import assert from 'node:assert/strict';
import {
  CELL,
  M1_WAVES,
  PREP_CARDS_PER_ROUND,
  PREP_TIMER_COOP_SEC,
  PREP_TIMER_SOLO_SEC,
  TETROMINOES,
  TETROMINO_KEYS,
  TOWERS,
  rotateOffsets,
} from '../src/core/constants.js';
import { cellIndex, computeDistanceField, tracePath, validateBlockPlacement } from '../src/core/pathfinding.js';
import {
  createGameState,
  drainEvents,
  getWaveEnemyCounts,
  getWaveTotalEnemies,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  selectTarget,
  spawnEnemyAt,
  startNextWave,
  stepSimulation,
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
  console.log('PASS: all 7 tetrominoes have distinct unique colors');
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

// 5. Increased wave counts & accurate remaining/total enemy counter
{
  assert.equal(getWaveTotalEnemies(M1_WAVES[0]), 16, 'Wave 1 should have 16 enemies');
  assert.equal(getWaveTotalEnemies(M1_WAVES[4]), 50, 'Wave 5 should have 50 enemies');

  const state = createGameState({ preset: 'solo', seed: 44 });
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 16, total: 16 });
  const started = startNextWave(state);
  assert.equal(started.totalEnemies, 16);
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 16, total: 16 });

  // Advance until first enemy spawns, then kill it and verify counter drops to 15/16
  for (let i = 0; i < 60; i++) {
    stepSimulation(state, 1 / 60);
    if (state.enemies.length > 0) break;
  }
  assert.ok(state.enemies.length > 0);
  state.enemies.shift();
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 15, total: 16 });
  console.log('PASS: increased monster counts (16..50) & accurate remaining/total tracking');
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
  assert.equal(state.tool, 'tower');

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

// 13. Targeting 'first' prioritizes path progress + full Wave 1 (16 enemies) clears and resets to Wave 2 (24)
{
  const tower = { col: 5, row: 5, range: 5, targeting: 'first' };
  const closeButBehind = { id: 1, x: 5.2, z: 5.1, hp: 100, remainingPathDist: 10, dead: false, reachedCore: false };
  const farButFirst = { id: 2, x: 9.0, z: 5.0, hp: 50, remainingPathDist: 2, dead: false, reachedCore: false };
  assert.equal(selectTarget(tower, [closeButBehind, farButFirst])?.id, 2);

  const state = createGameState({ preset: 'solo', seed: 21 });
  // Place 4 wall tiles near NW/NE routes and mount 4 arrow towers (4 x 40 = 160g)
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
  assert.equal(state.phase, 'prep');
  assert.equal(state.waveIndex, 1);
  assert.equal(state.hand.length, 3);
  assert.equal(state.prepTimeRemaining, PREP_TIMER_SOLO_SEC);
  assert.deepEqual(getWaveEnemyCounts(state), { remaining: 24, total: 24 });
  console.log(`PASS: targeting 'first' & full Wave 1 (16 enemies) clear -> Wave 2 (24 total, gold=${state.gold})`);
}

console.log('ALL CORE TESTS PASSED');
