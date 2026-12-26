// Drop Defence v3.0 — Shared core constants & baseline data (M1.3 Outdoor Storybook)

export const GAME_VERSION = '3.0.0-m1.3';

export const PREP_CARDS_PER_ROUND = 3;
export const PREP_TIMER_SOLO_SEC = 100;
export const PREP_TIMER_COOP_SEC = 60;

export const CELL = Object.freeze({
  EMPTY: 0,
  WALL: 1,
  CORE: 2, // 2x2 Medieval Castle Keep
  SPAWN: 3,
  OBSTACLE: 4, // Real tree or rock obstacle blocking both enemies and building
});

// Monster spawns sit on the North edge (row 0, -Z); Castle Keep sits on the South (+Z).
// Trees & rocks inside the arena are real gameplay obstacles (no bonus pedestals).
export const MAP_PRESETS = Object.freeze({
  solo: Object.freeze({
    cols: 14,
    rows: 14,
    coreOrigin: Object.freeze({ col: 6, row: 11 }), // 2x2: cols 6-7, rows 11-12
    spawns: Object.freeze([
      Object.freeze({ id: 'spawn-nw', col: 2, row: 0 }),
      Object.freeze({ id: 'spawn-ne', col: 11, row: 0 }),
    ]),
    obstacles: Object.freeze([
      Object.freeze({ col: 5, row: 2, kind: 'tree' }),
      Object.freeze({ col: 8, row: 2, kind: 'rock' }),
      Object.freeze({ col: 6, row: 5, kind: 'rock' }),
      Object.freeze({ col: 7, row: 5, kind: 'tree' }),
      Object.freeze({ col: 2, row: 6, kind: 'tree' }),
      Object.freeze({ col: 11, row: 6, kind: 'tree' }),
      Object.freeze({ col: 1, row: 9, kind: 'rock' }),
      Object.freeze({ col: 12, row: 9, kind: 'rock' }),
    ]),
    startingGold: 160,
    startingHp: 20,
    prepTimeLimit: PREP_TIMER_SOLO_SEC,
  }),
  coop: Object.freeze({
    cols: 16,
    rows: 18,
    coreOrigin: Object.freeze({ col: 7, row: 15 }), // 2x2: cols 7-8, rows 15-16
    spawns: Object.freeze([
      Object.freeze({ id: 'spawn-nw', col: 2, row: 0 }),
      Object.freeze({ id: 'spawn-ne', col: 13, row: 0 }),
    ]),
    obstacles: Object.freeze([
      Object.freeze({ col: 5, row: 3, kind: 'tree' }),
      Object.freeze({ col: 10, row: 3, kind: 'rock' }),
      Object.freeze({ col: 7, row: 6, kind: 'rock' }),
      Object.freeze({ col: 8, row: 6, kind: 'tree' }),
      Object.freeze({ col: 2, row: 9, kind: 'tree' }),
      Object.freeze({ col: 13, row: 9, kind: 'tree' }),
      Object.freeze({ col: 4, row: 12, kind: 'rock' }),
      Object.freeze({ col: 11, row: 12, kind: 'rock' }),
    ]),
    startingGold: 110,
    startingHp: 25,
    prepTimeLimit: PREP_TIMER_COOP_SEC,
  }),
});

// Standard 7 Tetrominoes, each with its own unmistakable 3-tone storybook palette
export const TETROMINOES = Object.freeze({
  I: Object.freeze({
    id: 'I',
    color: '#2ea7e8',
    capColor: '#70ceff',
    baseColor: '#1c6b9c',
    cells: Object.freeze([[0, 0], [1, 0], [2, 0], [3, 0]]),
  }),
  O: Object.freeze({
    id: 'O',
    color: '#f0b92b',
    capColor: '#ffe073',
    baseColor: '#ad7b0e',
    cells: Object.freeze([[0, 0], [1, 0], [0, 1], [1, 1]]),
  }),
  T: Object.freeze({
    id: 'T',
    color: '#9b59d6',
    capColor: '#c894f7',
    baseColor: '#5e2e8c',
    cells: Object.freeze([[1, 0], [0, 1], [1, 1], [2, 1]]),
  }),
  S: Object.freeze({
    id: 'S',
    color: '#1cc49c',
    capColor: '#66ebd0',
    baseColor: '#0e7d63',
    cells: Object.freeze([[1, 0], [2, 0], [0, 1], [1, 1]]),
  }),
  Z: Object.freeze({
    id: 'Z',
    color: '#e8485a',
    capColor: '#ff8796',
    baseColor: '#992130',
    cells: Object.freeze([[0, 0], [1, 0], [1, 1], [2, 1]]),
  }),
  J: Object.freeze({
    id: 'J',
    color: '#4466e8',
    capColor: '#859eff',
    baseColor: '#263c99',
    cells: Object.freeze([[0, 0], [0, 1], [1, 1], [2, 1]]),
  }),
  L: Object.freeze({
    id: 'L',
    color: '#f27b2c',
    capColor: '#ffad70',
    baseColor: '#a84a0e',
    cells: Object.freeze([[2, 0], [0, 1], [1, 1], [2, 1]]),
  }),
});

export const TETROMINO_KEYS = Object.freeze(Object.keys(TETROMINOES));

export function rotateOffsets(offsets, turns = 0) {
  const n = ((turns % 4) + 4) % 4;
  let pts = offsets.map(([x, y]) => [x, y]);
  for (let i = 0; i < n; i++) {
    pts = pts.map(([x, y]) => [-y, x]);
  }
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
  }
  return pts.map(([x, y]) => [x - minX, y - minY]);
}

export const TOWERS = Object.freeze({
  arrow: Object.freeze({
    id: 'arrow',
    name: '箭塔',
    cost: 40,
    damage: 12,
    fireRate: 1.5, // shots/sec -> 18 DPS
    range: 3.5, // cells (exact XZ ground circle radius)
    footprint: 1,
    projectileSpeed: 11.5, // cells/sec
    color: '#5ec9f0',
    defaultTargeting: 'first',
  }),
});

export const ENEMIES = Object.freeze({
  grunt: Object.freeze({
    id: 'grunt',
    name: '小鬼',
    hp: 42,
    speed: 1.75, // cells/sec
    armor: 0,
    bounty: 7,
    coreDamage: 1,
    color: '#e03e52',
    scale: 1.0,
  }),
  runner: Object.freeze({
    id: 'runner',
    name: '疾影鼠',
    hp: 26,
    speed: 3.1,
    armor: 0,
    bounty: 8,
    coreDamage: 1,
    color: '#f59c2f',
    scale: 0.82,
  }),
  armored: Object.freeze({
    id: 'armored',
    name: '鐵甲兵',
    hp: 105,
    speed: 1.15,
    armor: 0.45,
    bounty: 14,
    coreDamage: 2,
    color: '#6b7e99',
    scale: 1.16,
  }),
});

// Increased monster counts for livelier waves (16 / 24 / 30 / 40 / 50 total)
export const M1_WAVES = Object.freeze([
  {
    groups: [{ type: 'grunt', count: 16, spacing: 0.62 }],
    clearBonus: 40,
  },
  {
    groups: [
      { type: 'grunt', count: 14, spacing: 0.55 },
      { type: 'runner', count: 10, spacing: 0.36 },
    ],
    clearBonus: 55,
  },
  {
    groups: [
      { type: 'grunt', count: 16, spacing: 0.50 },
      { type: 'armored', count: 8, spacing: 0.95 },
      { type: 'runner', count: 6, spacing: 0.35 },
    ],
    clearBonus: 70,
  },
  {
    groups: [
      { type: 'runner', count: 18, spacing: 0.30 },
      { type: 'armored', count: 12, spacing: 0.82 },
      { type: 'grunt', count: 10, spacing: 0.42 },
    ],
    clearBonus: 85,
  },
  {
    groups: [
      { type: 'grunt', count: 20, spacing: 0.38 },
      { type: 'armored', count: 14, spacing: 0.75 },
      { type: 'runner', count: 16, spacing: 0.28 },
    ],
    clearBonus: 120,
  },
]);
