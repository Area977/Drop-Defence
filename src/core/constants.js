// Drop Defence v3.0 — Shared core constants & baseline data (M1.2 Refinement)

export const GAME_VERSION = '3.0.0-m1.2';

export const PREP_CARDS_PER_ROUND = 3;
export const PREP_TIMER_SOLO_SEC = 100;
export const PREP_TIMER_COOP_SEC = 60;

export const CELL = Object.freeze({
  EMPTY: 0,
  WALL: 1,
  CORE: 2,
  SPAWN: 3,
  OBSTACLE: 4,
});

export const BONUS = Object.freeze({
  NONE: 0,
  RANGE: 1, // +20% tower range
  HASTE: 2, // +20% tower fire rate
});

// Monster spawns sit on the North edge (row 0, -Z); Ember Core sits on the South (+Z).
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
      { col: 6, row: 5 }, { col: 7, row: 5 },
      { col: 1, row: 7 }, { col: 12, row: 7 },
    ]),
    bonuses: Object.freeze([
      { col: 3, row: 3, type: BONUS.RANGE },
      { col: 10, row: 3, type: BONUS.RANGE },
      { col: 4, row: 8, type: BONUS.HASTE },
      { col: 9, row: 8, type: BONUS.HASTE },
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
      { col: 7, row: 6 }, { col: 8, row: 6 },
      { col: 2, row: 10 }, { col: 13, row: 10 },
    ]),
    bonuses: Object.freeze([
      { col: 4, row: 4, type: BONUS.RANGE },
      { col: 11, row: 4, type: BONUS.RANGE },
      { col: 5, row: 11, type: BONUS.HASTE },
      { col: 10, row: 11, type: BONUS.HASTE },
    ]),
    startingGold: 110,
    startingHp: 25,
    prepTimeLimit: PREP_TIMER_COOP_SEC,
  }),
});

// Standard 7 Tetrominoes defined as [dx, dy] offsets relative to anchor
export const TETROMINOES = Object.freeze({
  I: Object.freeze({ id: 'I', color: '#58b4e3', cells: Object.freeze([[0, 0], [1, 0], [2, 0], [3, 0]]) }),
  O: Object.freeze({ id: 'O', color: '#e6be58', cells: Object.freeze([[0, 0], [1, 0], [0, 1], [1, 1]]) }),
  T: Object.freeze({ id: 'T', color: '#b47ae0', cells: Object.freeze([[1, 0], [0, 1], [1, 1], [2, 1]]) }),
  S: Object.freeze({ id: 'S', color: '#5fd18b', cells: Object.freeze([[1, 0], [2, 0], [0, 1], [1, 1]]) }),
  Z: Object.freeze({ id: 'Z', color: '#e06b6b', cells: Object.freeze([[0, 0], [1, 0], [1, 1], [2, 1]]) }),
  J: Object.freeze({ id: 'J', color: '#6b8ee0', cells: Object.freeze([[0, 0], [0, 1], [1, 1], [2, 1]]) }),
  L: Object.freeze({ id: 'L', color: '#e09a58', cells: Object.freeze([[2, 0], [0, 1], [1, 1], [2, 1]]) }),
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
    range: 3.5, // cells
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
    bounty: 10,
    coreDamage: 1,
    color: '#d94854',
    scale: 1.0,
  }),
  runner: Object.freeze({
    id: 'runner',
    name: '疾影鼠',
    hp: 26,
    speed: 3.1,
    armor: 0,
    bounty: 12,
    coreDamage: 1,
    color: '#f2a43b',
    scale: 0.78,
  }),
  armored: Object.freeze({
    id: 'armored',
    name: '鐵甲兵',
    hp: 105,
    speed: 1.15,
    armor: 0.45,
    bounty: 18,
    coreDamage: 2,
    color: '#8f9db3',
    scale: 1.18,
  }),
});

// M1 greybox sample waves (M2 expands to full 12-wave roguelite curve + bosses)
export const M1_WAVES = Object.freeze([
  {
    groups: [{ type: 'grunt', count: 8, spacing: 0.85 }],
    clearBonus: 35,
  },
  {
    groups: [
      { type: 'grunt', count: 8, spacing: 0.75 },
      { type: 'runner', count: 5, spacing: 0.45 },
    ],
    clearBonus: 45,
  },
  {
    groups: [
      { type: 'grunt', count: 8, spacing: 0.65 },
      { type: 'armored', count: 4, spacing: 1.25 },
    ],
    clearBonus: 55,
  },
  {
    groups: [
      { type: 'runner', count: 10, spacing: 0.35 },
      { type: 'armored', count: 6, spacing: 1.05 },
    ],
    clearBonus: 70,
  },
  {
    groups: [
      { type: 'grunt', count: 12, spacing: 0.45 },
      { type: 'armored', count: 6, spacing: 0.9 },
      { type: 'runner', count: 8, spacing: 0.32 },
    ],
    clearBonus: 90,
  },
]);
