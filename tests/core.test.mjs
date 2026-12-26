import assert from 'node:assert/strict';
import { BONUS, CELL, TETROMINOES, rotateOffsets } from '../src/core/constants.js';
import { cellIndex, computeDistanceField, tracePath, validateBlockPlacement } from '../src/core/pathfinding.js';
import {
  createGameState,
  placeSelectedBlock,
  placeTower,
  previewSelectedBlock,
  selectTarget,
  spawnEnemyAt,
  startNextWave,
  stepSimulation,
} from '../src/core/sim.js';

// 1. Rotation normalizes offsets to start at (0,0) bounding box
{
  const iRot = rotateOffsets(TETROMINOES.I.cells, 1);
  assert.equal(iRot.length, 4);
  const xs = iRot.map(([x]) => x);
  const ys = iRot.map(([, y]) => y);
  assert.equal(Math.min(...xs), 0);
  assert.equal(Math.min(...ys), 0);
  assert.deepEqual([...new Set(xs)].length, 1, 'I rotated 90deg should be vertical');
  assert.deepEqual([...new Set(ys)].length, 4, 'I rotated 90deg should span 4 rows');
  console.log('PASS: tetromino rotation normalization');
}

// 2. Placing a wall lengthens path and updates distance field cleanly
{
  const state = createGameState({ preset: 'solo', seed: 42 });
  const initialLen = state.totalPathLength;
  assert.ok(initialLen > 0, 'Initial path length must be positive');

  // Place an 'I' barrier horizontally blocking rows along the core's approach
  // First add a short wall stub right east of spawn-north to force a detour
  state.grid[cellIndex(2, 1, state.cols)] = CELL.WALL;
  state.grid[cellIndex(2, 2, state.cols)] = CELL.WALL;
  state.grid[cellIndex(2, 3, state.cols)] = CELL.WALL;
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);
  const beforeLen = state.distanceField[cellIndex(state.spawns[0].col, state.spawns[0].row, state.cols)]
    + state.distanceField[cellIndex(state.spawns[1].col, state.spawns[1].row, state.cols)];
  state.totalPathLength = beforeLen;

  // Card index 2 is 'I'; rotate vertical and extend the barrier so north spawn must backtrack south around it
  state.selectedHandIndex = 2;
  state.rotation = 1;
  const preview = previewSelectedBlock(state, 2, 4);
  assert.equal(preview.ok, true, `Expected legal placement, got: ${preview.reason}`);
  assert.ok(preview.delta > 0, `Extending barrier should strictly lengthen path (got delta=${preview.delta})`);

  const placed = placeSelectedBlock(state, 2, 4);
  assert.equal(placed.ok, true);
  assert.equal(state.totalPathLength, preview.nextDist);
  console.log(`PASS: wall placement lengthens maze (${initialLen} base -> ${beforeLen} -> ${placed.nextDist})`);
}

// 3. Anti-blocking: refuse walling off a spawn point completely
{
  const state = createGameState({ preset: 'solo', seed: 7 });
  const north = state.spawns[0]; // (0, 2)
  // Manually box in north spawn on east (1,2) and south (0,3) leaving only north (0,1)
  state.grid[cellIndex(north.col + 1, north.row, state.cols)] = CELL.WALL;
  state.grid[cellIndex(north.col, north.row + 1, state.cols)] = CELL.WALL;
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);

  // Attempting to block (0,1) completely seals off spawn
  const res = validateBlockPlacement(state, [{ col: north.col, row: north.row - 1 }]);
  assert.equal(res.ok, false, 'Sealing off a spawn must be rejected');
  assert.match(res.reason, /封死/);
  console.log('PASS: anti-blocking refuses sealing off a spawn');
}

// 4. Anti-blocking: refuse trapping an active enemy mid-wave
{
  const state = createGameState({ preset: 'solo', seed: 9 });
  const enemy = spawnEnemyAt(state, 'grunt', 0);
  // Move enemy to open cell (3, 1) and surround 3 sides
  enemy.x = 3;
  enemy.z = 1;
  state.grid[cellIndex(3, 0, state.cols)] = CELL.WALL;
  state.grid[cellIndex(2, 1, state.cols)] = CELL.WALL;
  state.grid[cellIndex(4, 1, state.cols)] = CELL.WALL;
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);

  const trapRes = validateBlockPlacement(state, [{ col: 3, row: 2 }]);
  assert.equal(trapRes.ok, false, 'Trapping an active enemy must be rejected');
  assert.match(trapRes.reason, /困在/);

  const crushRes = validateBlockPlacement(state, [{ col: 3, row: 1 }]);
  assert.equal(crushRes.ok, false, 'Placing directly on top of an enemy must be rejected');
  console.log('PASS: anti-blocking refuses trapping or crushing active enemies');
}

// 5. Fast enemy (speed x10) keeps corner travel time within 1 tick of path_length / speed
{
  const state = createGameState({ preset: 'solo', seed: 11 });
  // Build a zigzag wall forcing sharp 90deg corners
  const walls = [
    [3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5],
    [6, 11], [6, 10], [6, 9], [6, 8], [6, 7], [6, 6], [6, 5], [6, 4], [6, 3],
  ];
  for (const [c, r] of walls) {
    state.grid[cellIndex(c, r, state.cols)] = CELL.WALL;
  }
  state.distanceField = computeDistanceField(state.grid, state.cols, state.rows, state.coreCells);
  const path = tracePath(state.distanceField, state.cols, state.rows, state.spawns[0].col, state.spawns[0].row);
  assert.ok(path && path.length > 10, 'Zigzag path must exist');

  const enemy = spawnEnemyAt(state, 'runner', 0);
  enemy.speed = enemy.speed * 10; // 31 cells/sec -> very sharp corners!
  enemy.waypoints = path.slice(1);
  const pathLength = path.length - 1; // unit grid steps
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

// 6. Targeting 'first' selects enemy with highest path progress even if another is closer
{
  const tower = { col: 5, row: 5, range: 5, targeting: 'first' };
  const closeButBehind = { id: 1, x: 5.2, z: 5.1, hp: 100, remainingPathDist: 10, dead: false, reachedCore: false };
  const farButFirst = { id: 2, x: 9.0, z: 5.0, hp: 50, remainingPathDist: 2, dead: false, reachedCore: false };
  const picked = selectTarget(tower, [closeButBehind, farButFirst]);
  assert.equal(picked?.id, 2, 'Default first targeting must pick smallest remainingPathDist');
  console.log('PASS: targeting "first" prioritizes path progress over Euclidean distance');
}

// 7. Tower placement rejects empty non-bonus ground and applies bonus pedestal multipliers
{
  const state = createGameState({ preset: 'solo', seed: 13 });
  assert.equal(placeTower(state, 2, 2, 'arrow').ok, false, 'Cannot place arrow tower on flat empty floor');

  // Bonus RANGE tile at (4, 2) in solo preset
  const rangeCheck = state.bonusGrid[cellIndex(4, 2, state.cols)];
  assert.equal(rangeCheck, BONUS.RANGE);
  const placedOnBonus = placeTower(state, 4, 2, 'arrow');
  assert.equal(placedOnBonus.ok, true);
  assert.ok(placedOnBonus.tower.range > 3.5, 'RANGE bonus tile must boost tower range by +20%');
  assert.equal(state.gold, 160 - 40);

  // Place on wall tile
  state.grid[cellIndex(7, 5, state.cols)] = CELL.WALL;
  const placedOnWall = placeTower(state, 7, 5, 'arrow');
  assert.equal(placedOnWall.ok, true);
  assert.equal(placedOnWall.tower.elevation, 0.88);
  console.log('PASS: tower placement validation and bonus tile modifiers');
}

// 8. Wave clears cleanly with bonus gold after towers kill enemies
{
  const state = createGameState({ preset: 'solo', seed: 21 });
  // Place walls along north & south corridors and mount 3 towers on bonus/wall spots
  state.grid[cellIndex(2, 2, state.cols)] = CELL.WALL;
  state.grid[cellIndex(3, 2, state.cols)] = CELL.WALL;
  state.grid[cellIndex(4, 9, state.cols)] = CELL.WALL;
  placeTower(state, 4, 2, 'arrow'); // range bonus
  placeTower(state, 4, 9, 'arrow'); // range bonus
  placeTower(state, 9, 4, 'arrow'); // haste bonus
  placeTower(state, 9, 7, 'arrow'); // haste bonus
  assert.equal(state.gold, 0);

  assert.equal(startNextWave(state).ok, true);
  for (let i = 0; i < 60 * 30; i++) {
    stepSimulation(state, 1 / 60);
    if (state.phase !== 'combat') break;
  }
  assert.equal(state.phase, 'prep', 'Wave 1 should clear back into prep phase');
  assert.equal(state.waveIndex, 1);
  assert.ok(state.gold > 0, 'Clearing wave 1 should award kill bounties and clear bonus');
  console.log(`PASS: wave 1 full combat clear (gold=${state.gold}, hp=${state.coreHp}/${state.maxCoreHp})`);
}

console.log('ALL CORE TESTS PASSED');
