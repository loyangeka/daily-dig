/**
 * Daily Dig — pure game core (no platform imports).
 * The map is a pure function of the UTC day: every player in the world
 * digs the same map on the same day, which is what makes the community
 * heatmap and the daily leaderboard fair.
 */

export const GRID = 6; // 6 x 6 tiles
export const CELLS = GRID * GRID;
export const MAX_DIGS = 8;

export type CellContent = 'chest' | 'gem' | 'gold' | 'trap' | 'empty';

export const POINTS: Record<CellContent, number> = {
  chest: 500,
  gem: 50,
  gold: 30,
  trap: -40,
  empty: 0,
};

/** Finding the chest ends the round; each unused dig converts to bonus. */
export const CHEST_BONUS_PER_DIG = 20;

/** Contents per map: 1 chest, 4 gems, 7 gold, 5 traps, 19 empty. */
const BAG: CellContent[] = [
  'chest',
  'gem', 'gem', 'gem', 'gem',
  'gold', 'gold', 'gold', 'gold', 'gold', 'gold', 'gold',
  'trap', 'trap', 'trap', 'trap', 'trap',
];

/** UTC day key, e.g. "2026-12-01". A new map drops at 00:00 UTC. */
export function dayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Previous UTC day key (for streak math). */
export function prevDayKey(day: string): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Milliseconds until the next map (next 00:00 UTC). */
export function msUntilNextDay(now: Date = new Date()): number {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return next.getTime() - now.getTime();
}

/** FNV-1a string hash -> uint32 seed. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 PRNG — tiny, fast, deterministic across JS engines. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate the map for a day key. Deterministic: same input, same map,
 * on the server, in tests, anywhere. The server is the only place the
 * full map is ever materialised during play; clients learn cells one
 * dig at a time.
 */
export function generateMap(day: string): CellContent[] {
  const rand = mulberry32(hashSeed(`daily-dig:${day}`));
  const cells: CellContent[] = new Array<CellContent>(CELLS).fill('empty');
  const bag = [...BAG];
  // Fisher-Yates shuffle of the prize bag, then deal onto random tiles.
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  const positions = Array.from({ length: CELLS }, (_, i) => i);
  for (let i = positions.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  bag.forEach((content, k) => {
    cells[positions[k]] = content;
  });
  return cells;
}

export function chestIndex(map: CellContent[]): number {
  return map.indexOf('chest');
}

/** Manhattan distance from a tile to the chest — the in-game hint. */
export function distanceToChest(map: CellContent[], idx: number): number {
  const c = chestIndex(map);
  const dx = Math.abs((idx % GRID) - (c % GRID));
  const dy = Math.abs(Math.floor(idx / GRID) - Math.floor(c / GRID));
  return dx + dy;
}
