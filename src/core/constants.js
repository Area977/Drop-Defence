// Drop Defence v3.0 — Shared core constants & baseline data (M3 Online Co-op + M2 Towers, Runes, 12 Waves)

export const GAME_VERSION = '3.0.0-m3.0';

export const PREP_CARDS_PER_ROUND = 3;
export const PREP_TIMER_SOLO_SEC = 100;
export const PREP_TIMER_COOP_SEC = 60;
export const COOP_BOUNTY_SHARE = 0.6;
export const COOP_CLEAR_BONUS_SHARE = 0.75;

export const SELL_REFUND_RATE = 0.7;
export const MAX_TOWER_LEVEL = 3;
export const UPGRADE_COST_MULT = Object.freeze([1.0, 0.8, 1.3]);
export const TOWER_LEVEL_STATS = Object.freeze([
  Object.freeze({ dmg: 1.0, rate: 1.0, rangeBonus: 0 }),
  Object.freeze({ dmg: 1.45, rate: 1.14, rangeBonus: 0.25 }),
  Object.freeze({ dmg: 2.0, rate: 1.25, rangeBonus: 0.5 }),
]);
export const TARGETING_MODES = Object.freeze(['first', 'strongest', 'closest']);
export const TARGETING_LABELS = Object.freeze({
  first: '最前',
  strongest: '最強',
  closest: '最近',
});
export const WAVE_HP_GROWTH = 1.19;
export const WAVE_SPEED_GROWTH = 0.022;
export const WAVE_ARMOR_GROWTH = 0.012;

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
    label: 'I形',
    color: '#2ea7e8',
    capColor: '#70ceff',
    baseColor: '#1c6b9c',
    cells: Object.freeze([[0, 0], [1, 0], [2, 0], [3, 0]]),
  }),
  O: Object.freeze({
    id: 'O',
    label: '方形',
    color: '#f0b92b',
    capColor: '#ffe073',
    baseColor: '#ad7b0e',
    cells: Object.freeze([[0, 0], [1, 0], [0, 1], [1, 1]]),
  }),
  T: Object.freeze({
    id: 'T',
    label: 'T形',
    color: '#9b59d6',
    capColor: '#c894f7',
    baseColor: '#5e2e8c',
    cells: Object.freeze([[1, 0], [0, 1], [1, 1], [2, 1]]),
  }),
  S: Object.freeze({
    id: 'S',
    label: 'S形',
    color: '#1cc49c',
    capColor: '#66ebd0',
    baseColor: '#0e7d63',
    cells: Object.freeze([[1, 0], [2, 0], [0, 1], [1, 1]]),
  }),
  Z: Object.freeze({
    id: 'Z',
    label: 'Z形',
    color: '#e8485a',
    capColor: '#ff8796',
    baseColor: '#992130',
    cells: Object.freeze([[0, 0], [1, 0], [1, 1], [2, 1]]),
  }),
  J: Object.freeze({
    id: 'J',
    label: 'L形',
    color: '#4466e8',
    capColor: '#859eff',
    baseColor: '#263c99',
    cells: Object.freeze([[0, 0], [0, 1], [1, 1], [2, 1]]),
  }),
  L: Object.freeze({
    id: 'L',
    label: 'L形',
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
    icon: '🏹',
    cost: 40,
    damage: 13,
    fireRate: 1.55,
    range: 3.5,
    footprint: 1,
    projectileSpeed: 12.5,
    armorPierce: 0,
    splashRadius: 0,
    color: '#5ec9f0',
    defaultTargeting: 'first',
    desc: '高射速單體基礎火力',
  }),
  frost: Object.freeze({
    id: 'frost',
    name: '冰霜塔',
    icon: '❄️',
    cost: 55,
    damage: 8,
    fireRate: 0.95,
    range: 3.2,
    footprint: 1,
    projectileSpeed: 10.5,
    armorPierce: 0,
    splashRadius: 1.35,
    slowFactor: 0.36,
    slowPerLevel: 0.08,
    slowDuration: 2.3,
    color: '#6ce5ff',
    defaultTargeting: 'first',
    desc: '範圍冰凍減速控場',
  }),
  flame: Object.freeze({
    id: 'flame',
    name: '烈焰塔',
    icon: '🔥',
    cost: 65,
    damage: 9,
    fireRate: 1.4,
    range: 2.45,
    footprint: 1,
    projectileSpeed: 9.5,
    armorPierce: 0.15,
    splashRadius: 1.25,
    burnDps: 8,
    burnDuration: 2.6,
    color: '#ff7838',
    defaultTargeting: 'first',
    desc: '近距烈焰濺射與灼燒（減療 50%）',
  }),
  arcane: Object.freeze({
    id: 'arcane',
    name: '破甲弩砲',
    icon: '⚡',
    cost: 75,
    damage: 34,
    fireRate: 0.85,
    range: 4.5,
    footprint: 1,
    projectileSpeed: 15.0,
    armorPierce: 0.85,
    splashRadius: 0,
    color: '#b574ff',
    defaultTargeting: 'strongest',
    desc: '長程高傷，無視 85% 護甲',
  }),
  mortar: Object.freeze({
    id: 'mortar',
    name: '迫擊炮',
    icon: '💣',
    cost: 110,
    damage: 46,
    fireRate: 0.48,
    range: 5.6,
    footprint: 2,
    projectileSpeed: 6.2,
    arcHeight: 2.8,
    armorPierce: 0.2,
    splashRadius: 1.85,
    color: '#f2a93b',
    defaultTargeting: 'first',
    desc: '2×2 超遠程拋物線大範圍轟炸',
  }),
});

export const TOWER_KEYS = Object.freeze(['arrow', 'frost', 'flame', 'arcane', 'mortar']);

export const RUNES = Object.freeze({
  ember: Object.freeze({
    id: 'ember',
    name: '餘燼符文',
    icon: '🔥',
    color: '#ff6b35',
    desc: '攻擊附加灼燒 DOT 並降低治療 50%',
  }),
  sunder: Object.freeze({
    id: 'sunder',
    name: '碎甲符文',
    icon: '🛡️',
    color: '#e0b84c',
    desc: '命中削弱護甲 30% 且增傷 12%（3.5s）',
  }),
  chain: Object.freeze({
    id: 'chain',
    name: '連鎖符文',
    icon: '⚡',
    color: '#45e6ff',
    desc: '單體塔彈射 +2 目標（55% 傷）；範圍塔濺射 +35%',
  }),
  bounty: Object.freeze({
    id: 'bounty',
    name: '賞金符文',
    icon: '🪙',
    color: '#ffe066',
    desc: '標記敵人 4s，期間被擊殺額外 +30% 金幣',
  }),
});

export const RUNE_KEYS = Object.freeze(['ember', 'sunder', 'chain', 'bounty']);

export const ENEMIES = Object.freeze({
  grunt: Object.freeze({
    id: 'grunt',
    name: '小鬼',
    icon: '👺',
    hp: 44,
    speed: 1.80,
    armor: 0,
    bounty: 3,
    coreDamage: 1,
    color: '#e03e52',
    scale: 1.0,
  }),
  runner: Object.freeze({
    id: 'runner',
    name: '疾影鼠',
    icon: '🐀',
    hp: 28,
    speed: 3.15,
    armor: 0,
    bounty: 3,
    coreDamage: 1,
    color: '#f59c2f',
    scale: 0.82,
  }),
  armored: Object.freeze({
    id: 'armored',
    name: '鐵甲兵',
    icon: '🛡️',
    hp: 102,
    speed: 1.20,
    armor: 0.42,
    bounty: 5,
    coreDamage: 2,
    color: '#6b7e99',
    scale: 1.16,
  }),
  slime: Object.freeze({
    id: 'slime',
    name: '分裂史萊姆',
    icon: '🟢',
    hp: 58,
    speed: 1.55,
    armor: 0,
    bounty: 2,
    coreDamage: 1,
    color: '#52d64f',
    scale: 1.08,
    splitCount: 2,
    splitType: 'slimelet',
  }),
  slimelet: Object.freeze({
    id: 'slimelet',
    name: '小史萊姆',
    icon: '🫧',
    hp: 19,
    speed: 2.35,
    armor: 0,
    bounty: 1,
    coreDamage: 1,
    color: '#8cf266',
    scale: 0.62,
  }),
  healer: Object.freeze({
    id: 'healer',
    name: '薩滿治療師',
    icon: '💚',
    hp: 98,
    speed: 1.50,
    armor: 0.14,
    bounty: 6,
    coreDamage: 2,
    color: '#2ad69f',
    scale: 1.02,
    healRadius: 2.35,
    healAmount: 18,
    healInterval: 2.8,
  }),
  boss_elite: Object.freeze({
    id: 'boss_elite',
    name: '鐵鎚巨魔（精英）',
    icon: '👹',
    hp: 880,
    speed: 0.95,
    armor: 0.28,
    bounty: 50,
    coreDamage: 5,
    isBoss: true,
    maxSlow: 0.45,
    color: '#9e324a',
    scale: 1.58,
  }),
  boss: Object.freeze({
    id: 'boss',
    name: '攻城巨魔領主',
    icon: '👑',
    hp: 1550,
    speed: 0.88,
    armor: 0.30,
    bounty: 110,
    coreDamage: 10,
    isBoss: true,
    maxSlow: 0.4,
    color: '#7a1c38',
    scale: 1.92,
  }),
});

// 12-wave M2 curve (24-80+ spawns; verified 0 errors / 0 warnings with td_curve_check.py --strict)
export const WAVES = Object.freeze([
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'grunt', count: 24, spacing: 0.50 }),
    ]),
    clearBonus: 40,
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'grunt', count: 20, spacing: 0.45 }),
      Object.freeze({ type: 'runner', count: 14, spacing: 0.31 }),
    ]),
    clearBonus: 45,
    intro: 'runner',
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'grunt', count: 18, spacing: 0.40 }),
      Object.freeze({ type: 'armored', count: 9, spacing: 0.76 }),
      Object.freeze({ type: 'runner', count: 10, spacing: 0.30 }),
    ]),
    clearBonus: 55,
    intro: 'armored',
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'slime', count: 16, spacing: 0.56 }),
      Object.freeze({ type: 'grunt', count: 22, spacing: 0.35 }),
    ]),
    clearBonus: 60,
    intro: 'slime',
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'runner', count: 26, spacing: 0.23 }),
      Object.freeze({ type: 'armored', count: 12, spacing: 0.64 }),
      Object.freeze({ type: 'slime', count: 14, spacing: 0.52 }),
    ]),
    clearBonus: 70,
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'grunt', count: 24, spacing: 0.32 }),
      Object.freeze({ type: 'boss_elite', count: 1, spacing: 1.2 }),
      Object.freeze({ type: 'armored', count: 12, spacing: 0.58 }),
      Object.freeze({ type: 'runner', count: 14, spacing: 0.24 }),
    ]),
    clearBonus: 95,
    intro: 'boss_elite',
    isBossWave: true,
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'healer', count: 10, spacing: 0.70 }),
      Object.freeze({ type: 'grunt', count: 26, spacing: 0.30 }),
      Object.freeze({ type: 'armored', count: 14, spacing: 0.56 }),
    ]),
    clearBonus: 85,
    intro: 'healer',
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'slime', count: 22, spacing: 0.46 }),
      Object.freeze({ type: 'runner', count: 28, spacing: 0.21 }),
      Object.freeze({ type: 'healer', count: 10, spacing: 0.68 }),
      Object.freeze({ type: 'armored', count: 14, spacing: 0.52 }),
    ]),
    clearBonus: 95,
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'armored', count: 18, spacing: 0.50 }),
      Object.freeze({ type: 'healer', count: 12, spacing: 0.66 }),
      Object.freeze({ type: 'grunt', count: 24, spacing: 0.28 }),
      Object.freeze({ type: 'runner', count: 16, spacing: 0.23 }),
    ]),
    clearBonus: 110,
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'slime', count: 24, spacing: 0.44 }),
      Object.freeze({ type: 'runner', count: 30, spacing: 0.20 }),
      Object.freeze({ type: 'armored', count: 18, spacing: 0.48 }),
    ]),
    clearBonus: 125,
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'armored', count: 18, spacing: 0.48 }),
      Object.freeze({ type: 'healer', count: 12, spacing: 0.64 }),
      Object.freeze({ type: 'slime', count: 22, spacing: 0.44 }),
      Object.freeze({ type: 'runner', count: 28, spacing: 0.20 }),
    ]),
    clearBonus: 145,
  }),
  Object.freeze({
    groups: Object.freeze([
      Object.freeze({ type: 'armored', count: 16, spacing: 0.48 }),
      Object.freeze({ type: 'healer', count: 12, spacing: 0.64 }),
      Object.freeze({ type: 'boss', count: 1, spacing: 1.6 }),
      Object.freeze({ type: 'slime', count: 20, spacing: 0.46 }),
      Object.freeze({ type: 'runner', count: 24, spacing: 0.22 }),
    ]),
    clearBonus: 200,
    intro: 'boss',
    isBossWave: true,
  }),
]);

// Backward-compatible alias
export const M1_WAVES = WAVES;

export const REWARD_POOL = Object.freeze([
  Object.freeze({
    id: 'rune_ember',
    kind: 'rune',
    runeId: 'ember',
    category: '符文',
    icon: '🔥',
    title: '餘燼符文',
    desc: '獲得 1 枚餘燼符文：攻擊附加灼燒 DOT 並降低治療 50%',
  }),
  Object.freeze({
    id: 'rune_sunder',
    kind: 'rune',
    runeId: 'sunder',
    category: '符文',
    icon: '🛡️',
    title: '碎甲符文',
    desc: '獲得 1 枚碎甲符文：命中削弱護甲 30% 且增傷 12%（3.5s）',
  }),
  Object.freeze({
    id: 'rune_chain',
    kind: 'rune',
    runeId: 'chain',
    category: '符文',
    icon: '⚡',
    title: '連鎖符文',
    desc: '獲得 1 枚連鎖符文：單體彈射 +2 目標；範圍塔濺射 +35%',
  }),
  Object.freeze({
    id: 'rune_bounty',
    kind: 'rune',
    runeId: 'bounty',
    category: '符文',
    icon: '🪙',
    title: '賞金符文',
    desc: '獲得 1 枚賞金符文：標記 4s，期間擊殺額外 +30% 金幣',
  }),
  Object.freeze({
    id: 'buff_damage',
    kind: 'buff',
    stat: 'damageMult',
    amount: 0.12,
    category: '強化',
    icon: '⚔️',
    title: '王室鍛造',
    desc: '全塔傷害 +12%',
  }),
  Object.freeze({
    id: 'buff_firerate',
    kind: 'buff',
    stat: 'fireRateMult',
    amount: 0.10,
    category: '強化',
    icon: '💨',
    title: '疾風齒輪',
    desc: '全塔攻速 +10%',
  }),
  Object.freeze({
    id: 'buff_range',
    kind: 'buff',
    stat: 'rangeBonus',
    amount: 0.35,
    category: '強化',
    icon: '🔭',
    title: '鷹眼瞭望',
    desc: '全塔射程 +0.35 格',
  }),
  Object.freeze({
    id: 'buff_splash',
    kind: 'buff',
    stat: 'splashMult',
    amount: 0.20,
    category: '強化',
    icon: '💥',
    title: '擴爆火藥',
    desc: '烈焰／迫擊炮濺射 +20%',
  }),
  Object.freeze({
    id: 'buff_frost',
    kind: 'buff',
    stat: 'slowBonus',
    amount: 0.08,
    durationAmount: 0.5,
    category: '強化',
    icon: '❄️',
    title: '極寒凝霜',
    desc: '冰霜緩速 +8% 且持續 +0.5s',
  }),
  Object.freeze({
    id: 'econ_gold',
    kind: 'gold',
    amount: 85,
    category: '軍費',
    icon: '💰',
    title: '王室補給',
    desc: '立即獲得 +85g 軍費',
  }),
  Object.freeze({
    id: 'castle_repair',
    kind: 'heal',
    amount: 5,
    category: '戰術',
    icon: '🏰',
    title: '修補城牆',
    desc: '修復城堡生命 +5 HP',
  }),
  Object.freeze({
    id: 'tactic_extra_block',
    kind: 'block_bonus',
    blocks: 1,
    gold: 35,
    category: '戰術',
    icon: '🧱',
    title: '緊急徵磚',
    desc: '下回合多抽 1 件方塊 + 35g',
  }),
]);
