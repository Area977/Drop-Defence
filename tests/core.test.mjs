import assert from 'node:assert/strict';
import {
  BONUS,
  CELL,
  PREP_CARDS_PER_ROUND,
  PREP_TIMER_COOP_SEC,
  PREP_TIMER_SOLO_SEC,
  TETROMINOES,
  rotateOffsets,
} from '../src/core/constants.js';
import { cellIndex, computeDistanceField, tracePath, validateBlockPlacement } from '../src/core/pathfinding.js';
import {
  createGameState,
  drainEvents,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  selectTarget,
  spawnEnemyAt,
  startNextWave,
  stepSimulation,
} from '../src/core/sim.js';

// 1. Map orientation: spawns at North (row 0), Ember Core at South
{
  const solo = createGameState({ preset: 'solo', seed: 101 });
  assert.ok(solo.spawns.every((s) => s.row === 0), 'All solo spawns must sit on North edge (row 0)');
  assert.ok(solo.coreCells.every((c) => c.row >= solo.rows - 3), 'All solo core cells must sit on South side');
  assert.equal(solo.prepTimeLimit, PREP_TIMER_SOLO_SEC);
  assert.equal(solo.prepTimeRemaining, PREP_TIMER_SOLO_SEC);
  assert.equal(solo.hand.length, PREP_CARDS_PER_ROUND);

  const coop = createGameState({ preset: 'coop', seed: 202 });
  assert.ok(coop.spawns.every((s) => s.row === 0), 'All coop spawns must sit on North edge (row 0)');
  assert.ok(coop.coreCells.every((c) => c.row >= coop.rows - 3), 'All coop core cells must sit on South side');
  assert.equal(coop.prepTimeLimit, PREP_TIMER_COOP_SEC);
  assert.equal(coop.prepTimeRemaining, PREP_TIMER_COOP_SEC);
  assert.equal(coop.hand.length, PREP_CARDS_PER_ROUND);
  console.log('PASS: North->South map orientation & 100s/60s prep timers initialized');
}

// 2. Rotation normalizes offsets to start at (0,0) bounding box
{
  const iRot = rotateOffsets(TETROMINOES.I.cells, 1);
  assert.equal(iRot.length, 4);
  const xs = iRot.map(([x]) => x);
  const ys = iRot.map(([, y]) => y);
  assert.equal(Math.min(...xs), 0);
  assert.equal(Math.min(...ys), 0);
  assert.equal([...new Set(xs)].length, 1, 'I rotated 90deg should be vertical');
  assert.equal([...new Set(ys)].length, 4, 'I rotated 90deg should span 4 rows');
  console.log('PASS: tetromino rotation normalization');
}

// 3. Placing a wall lengthens path and consumes card WITHOUT refilling
{
  const state = createGameState({ preset: 'solo', seed: 42 });
  state.hand = [
    { uid: 1, shapeId: 'I' },
    { uid: 2, shapeId: 'T' },
    { uid: 3, shapeId: 'L' },
  ];
  // Add a partial west barrier at row 4 (cols 0..5); extending east across cols 6..9 forces NW spawn to detour past col 9 and backtrack
  for (let c = 0; c <= 5; c++) {
    state.grid[cellIndex(c, 4, state.cols)] = CELL.WALL;
  }
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);
  const beforeLen = state.distanceField[cellIndex(state.spawns[0].col, state.spawns[0].row, state.cols)]
    + state.distanceField[cellIndex(state.spawns[1].col, state.spawns[1].row, state.cols)];
  state.totalPathLength = beforeLen;

  state.selectedHandIndex = 0; // I horizontal (cols 6..9, row 4)
  state.rotation = 0;
  const preview = previewSelectedBlock(state, 6, 4);
  assert.equal(preview.ok, true, `Expected legal placement, got: ${preview.reason}`);
  assert.ok(preview.delta > 0, `Extending barrier across core approach should lengthen path (delta=${preview.delta})`);

  const placed = placeSelectedBlock(state, 6, 4);
  assert.equal(placed.ok, true);
  assert.equal(state.totalPathLength, preview.nextDist);
  assert.equal(state.hand.length, 2, 'Card must be consumed without refilling');
  assert.equal(placed.remaining, 2);
  console.log(`PASS: wall placement lengthens maze (${beforeLen} -> ${placed.nextDist}) & consumes card (3 -> 2)`);
}

// 4. Strictly 3 blocks per round limit + coop turn toggle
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
  assert.equal(state.hand.length, 2);

  assert.equal(placeSelectedBlock(state, 0, 6).ok, true);
  assert.equal(state.coopBlockTurnIndex, 0);
  assert.equal(state.hand.length, 1);

  assert.equal(placeSelectedBlock(state, 12, 3).ok, true);
  assert.equal(state.coopBlockTurnIndex, 1);
  assert.equal(state.hand.length, 0);
  assert.equal(state.tool, 'tower', 'Auto-switches to tower tool once 3 cards are spent');

  const fourth = placeSelectedBlock(state, 5, 5);
  assert.equal(fourth.ok, false);
  assert.match(fourth.reason, /已用完/);
  console.log('PASS: 3-block round limit enforced & coop turn index alternates');
}

// 5. Starting wave early destroys unused cards and blocks placement during combat
{
  const state = createGameState({ preset: 'solo', seed: 77 });
  assert.equal(placeSelectedBlock(state, 4, 2).ok, true);
  assert.equal(state.hand.length, 2);
  drainEvents(state);

  const started = startNextWave(state);
  assert.equal(started.ok, true);
  assert.equal(started.discarded, 2);
  assert.equal(state.hand.length, 0, 'Unused cards must be destroyed on wave start');
  const events = drainEvents(state);
  assert.ok(events.some((e) => e.type === 'cards_discarded' && e.count === 2));

  const midCombat = placeSelectedBlock(state, 8, 2);
  assert.equal(midCombat.ok, false);
  assert.match(midCombat.reason, /戰鬥中/);
  console.log('PASS: unused cards destroyed on wave start & combat blocks placement');
}

// 6. Prep countdown timer ticks in REAL TIME (ignores speed=2) and auto-starts wave at 0
{
  const solo = createGameState({ preset: 'solo', seed: 88 });
  solo.speed = 2;
  stepSimulation(solo, 0.1);
  assert.ok(Math.abs(solo.prepTimeRemaining - 99.9) < 1e-4, `Timer must ignore 2x speed (got ${solo.prepTimeRemaining})`);

  // Advance solo to timeout (remaining 99.9s -> 999 * 0.1s + small buffer)
  for (let i = 0; i < 1005; i++) {
    stepSimulation(solo, 0.1);
    if (solo.phase === 'combat') break;
  }
  assert.equal(solo.phase, 'combat', 'Solo prep timeout must auto-start combat');
  assert.equal(solo.hand.length, 0, 'Timeout must destroy unused cards');
  assert.ok(drainEvents(solo).some((e) => e.type === 'prep_timeout'));

  const coop = createGameState({ preset: 'coop', seed: 89 });
  assert.equal(coop.prepTimeRemaining, 60);
  for (let i = 0; i < 605; i++) {
    stepSimulation(coop, 0.1);
    if (coop.phase === 'combat') break;
  }
  assert.equal(coop.phase, 'combat', 'Coop 60s prep timeout must auto-start combat');
  console.log('PASS: real-time prep countdown timer (solo 100s / coop 60s) & timeout auto-start');
}

// 7. Anti-blocking: refuse sealing off a North spawn point completely
{
  const state = createGameState({ preset: 'solo', seed: 7 });
  const nw = state.spawns[0]; // (2, 0)
  state.grid[cellIndex(nw.col - 1, nw.row, state.cols)] = CELL.WALL;
  state.grid[cellIndex(nw.col + 1, nw.row, state.cols)] = CELL.WALL;
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);

  const res = validateBlockPlacement(state, [{ col: nw.col, row: nw.row + 1 }]);
  assert.equal(res.ok, false, 'Sealing off a North spawn must be rejected');
  assert.match(res.reason, /封死/);
  console.log('PASS: anti-blocking refuses sealing off a North spawn');
}

// 8. Anti-blocking: refuse trapping or crushing an active enemy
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
  assert.equal(trapRes.ok, false, 'Trapping an active enemy must be rejected');
  assert.match(trapRes.reason, /困在/);

  const crushRes = validateBlockPlacement(state, [{ col: 3, row: 2 }]);
  assert.equal(crushRes.ok, false, 'Placing directly on top of an enemy must be rejected');
  console.log('PASS: anti-blocking refuses trapping or crushing active enemies');
}

// 9. Fast enemy (speed x10) keeps corner travel time within 1 tick of path_length / speed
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
  assert.ok(path && path.length > 10, 'Zigzag path must exist');

  const enemy = spawnEnemyAt(state, 'runner', 0);
  enemy.speed = enemy.speed * 10;
  enemy.waypoints = path.slice(1);
  const pathLength = path.length - 1;
  const expectedTime = pathLength / enemy.speed;

  state.phase = 'combat';
  const tickDt = 1 / 60;
  let elapsed = 0;
  for (let i = 0; i < 600; i++) {
    stepSimulation(state, tickDt);
    elapsed += tickDt;
    if (enemy.reachedCore || state.enemies.length === 0) break;
  }
  assert.ok(enemy.reachedCore, 'Fast enemy should reach core');
  assert.ok(
    Math.abs(elapsed - expectedTime) <= tickDt + 1e-6,
    `Expected travel time ${expectedTime.toFixed(4)}s ± ${tickDt.toFixed(4)}s, got ${elapsed.toFixed(4)}s`
  );
  console.log(`PASS: fast enemy corner carry-over (${elapsed.toFixed(4)}s vs expected ${expectedTime.toFixed(4)}s)`);
}

// 10. Targeting 'first' selects enemy with highest path progress even if another is closer
{
  const tower = { col: 5, row: 5, range: 5, targeting: 'first' };
  const closeButBehind = { id: 1, x: 5.2, z: 5.1, hp: 100, remainingPathDist: 10, dead: false, reachedCore: false };
  const farButFirst = { id: 2, x: 9.0, z: 5.0, hp: 50, remainingPathDist: 2, dead: false, reachedCore: false };
  const picked = selectTarget(tower, [closeButBehind, farButFirst]);
  assert.equal(picked?.id, 2, 'Default first targeting must pick smallest remainingPathDist');
  console.log('PASS: targeting "first" prioritizes path progress over Euclidean distance');
}

// 11. Tower placement validates surface and applies bonus pedestal modifiers
{
  const state = createGameState({ preset: 'solo', seed: 13 });
  assert.equal(placeTower(state, 2, 2, 'arrow').ok, false, 'Cannot place arrow tower on flat empty floor');

  assert.equal(state.bonusGrid[cellIndex(3, 3, state.cols)], BONUS.RANGE);
  const placedOnBonus = placeTower(state, 3, 3, 'arrow');
  assert.equal(placedOnBonus.ok, true);
  assert.ok(placedOnBonus.tower.range > 3.5, 'RANGE bonus tile must boost tower range by +20%');
  assert.equal(state.gold, 160 - 40);

  state.grid[cellIndex(7, 7, state.cols)] = CELL.WALL;
  const placedOnWall = placeTower(state, 7, 7, 'arrow');
  assert.equal(placedOnWall.ok, true);
  assert.equal(placedOnWall.tower.elevation, 0.88);
  console.log('PASS: tower placement validation and bonus tile modifiers');
}

// 12. Full Wave 1 combat clear redraws 3 fresh cards and resets 100s prep timer
{
  const state = createGameState({ preset: 'solo', seed: 21 });
  state.grid[cellIndex(2, 2, state.cols)] = CELL.WALL;
  state.grid[cellIndex(11, 2, state.cols)] = CELL.WALL;
  placeTower(state, 3, 3, 'arrow'); // range bonus near NW spawn
  placeTower(state, 10, 3, 'arrow'); // range bonus near NE spawn
  placeTower(state, 4, 8, 'arrow'); // haste bonus
  placeTower(state, 9, 8, 'arrow'); // haste bonus
  assert.equal(state.gold, 0);

  assert.equal(startNextWave(state).ok, true);
  assert.equal(state.hand.length, 0);
  drainEvents(state);

  for (let i = 0; i < 60 * 35; i++) {
    stepSimulation(state, 1 / 60);
    if (state.phase !== 'combat') break;
  }
  assert.equal(state.phase, 'prep', 'Wave 1 should clear back into prep phase');
  assert.equal(state.waveIndex, 1);
  assert.equal(state.hand.length, 3, 'Wave clear must redraw 3 fresh cards');
  assert.equal(state.prepTimeRemaining, PREP_TIMER_SOLO_SEC, 'Wave clear must reset prep timer to 100s');
  assert.ok(state.gold > 0, 'Clearing wave 1 should award kill bounties and clear bonus');
  assert.ok(drainEvents(state).some((e) => e.type === 'prep_started'));
  console.log(`PASS: wave 1 clear redraws 3 cards & resets 100s timer (gold=${state.gold}, hp=${state.coreHp}/${state.maxCoreHp})`);
}

console.log('ALL CORE TESTS PASSED');
