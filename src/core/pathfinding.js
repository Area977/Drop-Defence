// Drop Defence v3.0 — Deterministic BFS flow-field & maze anti-blocking validator
import { CELL } from './constants.js';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function cellIndex(col, row, cols) {
  return row * cols + col;
}

export function isWalkableCell(value) {
  return value === CELL.EMPTY || value === CELL.SPAWN || value === CELL.CORE;
}

/**
 * Compute BFS shortest step distance from every walkable cell to the closest core cell.
 * Unreachable or blocked cells get -1.
 */
export function computeDistanceField(grid, cols, rows, coreCells, extraBlocked = null) {
  const total = cols * rows;
  const dist = new Int32Array(total);
  dist.fill(-1);

  let blockedSet = null;
  if (extraBlocked && extraBlocked.length > 0) {
    blockedSet = new Set();
    for (const c of extraBlocked) {
      blockedSet.add(cellIndex(c.col, c.row, cols));
    }
  }

  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (const core of coreCells) {
    const idx = cellIndex(core.col, core.row, cols);
    if (dist[idx] === -1) {
      dist[idx] = 0;
      queue[tail++] = idx;
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    const curCol = cur % cols;
    const curRow = (cur - curCol) / cols;
    const nextDist = dist[cur] + 1;

    for (let i = 0; i < 4; i++) {
      const nc = curCol + DIRS[i][0];
      const nr = curRow + DIRS[i][1];
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = cellIndex(nc, nr, cols);
      if (dist[nIdx] !== -1) continue;
      if (blockedSet && blockedSet.has(nIdx)) continue;
      if (!isWalkableCell(grid[nIdx])) continue;
      dist[nIdx] = nextDist;
      queue[tail++] = nIdx;
    }
  }

  return dist;
}

/**
 * Trace one canonical shortest path from (startCol, startRow) to the nearest core cell.
 * Returns null if unreachable.
 */
export function tracePath(dist, cols, rows, startCol, startRow) {
  if (startCol < 0 || startCol >= cols || startRow < 0 || startRow >= rows) return null;
  const startIdx = cellIndex(startCol, startRow, cols);
  if (dist[startIdx] < 0) return null;

  const path = [{ col: startCol, row: startRow }];
  let col = startCol;
  let row = startRow;
  let curDist = dist[startIdx];
  const maxSteps = cols * rows + 2;
  let steps = 0;

  while (curDist > 0 && steps++ < maxSteps) {
    let bestCol = -1;
    let bestRow = -1;
    let bestDist = curDist;

    for (let i = 0; i < 4; i++) {
      const nc = col + DIRS[i][0];
      const nr = row + DIRS[i][1];
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const d = dist[cellIndex(nc, nr, cols)];
      if (d >= 0 && d < bestDist) {
        bestDist = d;
        bestCol = nc;
        bestRow = nr;
      }
    }

    if (bestCol === -1) return null;
    col = bestCol;
    row = bestRow;
    curDist = bestDist;
    path.push({ col, row });
  }

  return curDist === 0 ? path : null;
}

export function sumSpawnDistances(spawns, dist, cols) {
  let sum = 0;
  for (const s of spawns) {
    const d = dist[cellIndex(s.col, s.row, cols)];
    if (d < 0) return -1;
    sum += d;
  }
  return sum;
}

export function computeSpawnPaths(spawns, dist, cols, rows) {
  const paths = [];
  for (const s of spawns) {
    const p = tracePath(dist, cols, rows, s.col, s.row);
    if (!p) return null;
    paths.push({ spawnId: s.id, points: p });
  }
  return paths;
}

/**
 * Validate whether placing a list of wall cells is legal:
 * 1. In bounds & strictly EMPTY cells (not wall/core/spawn/obstacle)
 * 2. Does not overlap any active ground enemy cell
 * 3. Every spawn point can still reach the core
 * 4. Every active ground enemy can still reach the core
 */
export function validateBlockPlacement(state, cells) {
  const { cols, rows, grid, coreCells, spawns, enemies, distanceField } = state;
  const prevDist = sumSpawnDistances(spawns, distanceField, cols);

  if (!cells || cells.length === 0) {
    return { ok: false, reason: '無效方塊', prevDist, nextDist: prevDist, delta: 0, paths: null };
  }

  const seen = new Set();
  for (const c of cells) {
    if (c.col < 0 || c.col >= cols || c.row < 0 || c.row >= rows) {
      return { ok: false, reason: '超出地圖邊界', prevDist, nextDist: prevDist, delta: 0, paths: null };
    }
    const idx = cellIndex(c.col, c.row, cols);
    if (seen.has(idx)) {
      return { ok: false, reason: '方塊格子重複', prevDist, nextDist: prevDist, delta: 0, paths: null };
    }
    seen.add(idx);
    if (grid[idx] !== CELL.EMPTY) {
      return { ok: false, reason: '與建築、核心或障礙重疊', prevDist, nextDist: prevDist, delta: 0, paths: null };
    }
  }

  // Reject placing directly onto an active enemy's cell
  for (const e of enemies) {
    if (e.dead || e.reachedCore) continue;
    const ec = Math.round(e.x);
    const er = Math.round(e.z);
    if (seen.has(cellIndex(ec, er, cols))) {
      return { ok: false, reason: '不能直接壓在怪物身上', prevDist, nextDist: prevDist, delta: 0, paths: null };
    }
  }

  const nextField = computeDistanceField(grid, cols, rows, coreCells, cells);

  for (const s of spawns) {
    if (nextField[cellIndex(s.col, s.row, cols)] < 0) {
      return { ok: false, reason: '不能封死怪物路線！', prevDist, nextDist: -1, delta: 0, paths: null };
    }
  }

  for (const e of enemies) {
    if (e.dead || e.reachedCore) continue;
    const ec = Math.max(0, Math.min(cols - 1, Math.round(e.x)));
    const er = Math.max(0, Math.min(rows - 1, Math.round(e.z)));
    if (nextField[cellIndex(ec, er, cols)] < 0) {
      return { ok: false, reason: '不能把怪物困在死胡同！', prevDist, nextDist: -1, delta: 0, paths: null };
    }
  }

  const nextDist = sumSpawnDistances(spawns, nextField, cols);
  const paths = computeSpawnPaths(spawns, nextField, cols, rows);

  return {
    ok: true,
    reason: '',
    prevDist,
    nextDist,
    delta: nextDist - prevDist,
    paths,
    distanceField: nextField,
  };
}
