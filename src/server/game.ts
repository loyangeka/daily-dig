/**
 * Daily Dig — session service. All game rules live here, written against
 * a tiny Store interface so the exact same logic runs on Devvit Redis
 * (production) and on an in-memory store (local harness + tests).
 */
import {
  CELLS,
  CHEST_BONUS_PER_DIG,
  MAX_DIGS,
  POINTS,
  dayKey,
  distanceToChest,
  generateMap,
  prevDayKey,
  type CellContent,
} from '../shared/core.js';

export interface Store {
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, fields: Record<string, string>): Promise<void>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  /** Top members, highest score first. */
  zTop(key: string, count: number): Promise<{ member: string; score: number }[]>;
  /** 0-based rank (highest score = 0), or -1 when absent. */
  zRank(key: string, member: string): Promise<number>;
  zCount(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
}

export interface DugCell {
  cell: number;
  content: CellContent;
  points: number;
  hint: number; // Manhattan distance to the chest, revealed on dig
}

export interface GameState {
  day: string;
  digsLeft: number;
  digs: DugCell[];
  score: number;
  finished: boolean;
  foundChest: boolean;
  streak: number;
  playersToday: number;
  leaderboard: { user: string; score: number }[];
  myRank: number | null; // 1-based, null until the player scores
  heat: number[]; // aggregate digs per tile (counts only — never contents)
  map: CellContent[] | null; // full reveal, only once the round is finished
}

export interface DigResult extends GameState {
  dug: DugCell;
  bonus: number; // chest bonus applied by this dig (0 otherwise)
}

const DAY_TTL_SECONDS = 3 * 24 * 60 * 60; // keep a couple of days of history

const k = {
  userDay: (day: string, user: string) => `dd:${day}:u:${user}`,
  heat: (day: string) => `dd:${day}:heat`,
  board: (day: string) => `dd:${day}:board`,
  players: (day: string) => `dd:${day}:players`,
  profile: (user: string) => `dd:profile:${user}`,
};

export class GameService {
  private store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  private async loadUserDay(day: string, user: string) {
    const raw = await this.store.hGetAll(k.userDay(day, user));
    const digs: DugCell[] = raw.digs ? (JSON.parse(raw.digs) as DugCell[]) : [];
    return {
      digs,
      score: Number(raw.score ?? 0),
      finished: raw.finished === '1',
      foundChest: raw.foundChest === '1',
    };
  }

  private async streakFor(user: string, day: string): Promise<number> {
    const p = await this.store.hGetAll(k.profile(user));
    return p.lastDay === day || p.lastDay === prevDayKey(day)
      ? Number(p.streak ?? 0)
      : 0;
  }

  /** Record that the user played today; returns the current streak. */
  private async touchStreak(user: string, day: string): Promise<number> {
    const p = await this.store.hGetAll(k.profile(user));
    if (p.lastDay === day) return Number(p.streak ?? 1);
    const streak = p.lastDay === prevDayKey(day) ? Number(p.streak ?? 0) + 1 : 1;
    await this.store.hSet(k.profile(user), { streak: String(streak), lastDay: day });
    return streak;
  }

  async getState(userId: string, now: Date = new Date()): Promise<GameState> {
    const day = dayKey(now);
    const me = await this.loadUserDay(day, userId);
    const heatRaw = await this.store.hGetAll(k.heat(day));
    const heat = Array.from({ length: CELLS }, (_, i) => Number(heatRaw[String(i)] ?? 0));
    const board = await this.store.zTop(k.board(day), 10);
    const rank = await this.store.zRank(k.board(day), userId);
    return {
      day,
      digsLeft: MAX_DIGS - me.digs.length,
      digs: me.digs,
      score: me.score,
      finished: me.finished,
      foundChest: me.foundChest,
      streak: await this.streakFor(userId, day),
      playersToday: await this.store.zCount(k.players(day)),
      leaderboard: board.map((e) => ({ user: e.member, score: e.score })),
      myRank: rank >= 0 ? rank + 1 : null,
      heat,
      map: me.finished ? generateMap(day) : null,
    };
  }

  async dig(userId: string, cell: number, now: Date = new Date()): Promise<DigResult> {
    const day = dayKey(now);
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS) {
      throw new Error('bad_cell');
    }
    const me = await this.loadUserDay(day, userId);
    if (me.finished) throw new Error('finished');
    if (me.digs.some((d) => d.cell === cell)) throw new Error('already_dug');
    if (me.digs.length >= MAX_DIGS) throw new Error('no_digs_left');

    const map = generateMap(day);
    const content = map[cell];
    let points = POINTS[content];
    let bonus = 0;
    const foundChest = content === 'chest';
    const digsLeftAfter = MAX_DIGS - (me.digs.length + 1);
    if (foundChest) {
      bonus = digsLeftAfter * CHEST_BONUS_PER_DIG;
      points += bonus;
    }
    const finished = foundChest || digsLeftAfter === 0;
    const dug: DugCell = {
      cell,
      content,
      points,
      hint: distanceToChest(map, cell),
    };
    const digs = [...me.digs, dug];
    const score = Math.max(0, me.score + points);

    const userDayKey = k.userDay(day, userId);
    await this.store.hSet(userDayKey, {
      digs: JSON.stringify(digs),
      score: String(score),
      finished: finished ? '1' : '0',
      foundChest: me.foundChest || foundChest ? '1' : '0',
    });
    await this.store.expire(userDayKey, DAY_TTL_SECONDS);
    await this.store.hIncrBy(k.heat(day), String(cell), 1);
    await this.store.expire(k.heat(day), DAY_TTL_SECONDS);
    await this.store.zAdd(k.board(day), userId, score);
    await this.store.zAdd(k.players(day), userId, 1);
    await this.store.expire(k.board(day), DAY_TTL_SECONDS);
    await this.store.expire(k.players(day), DAY_TTL_SECONDS);
    await this.touchStreak(userId, day);

    const state = await this.getState(userId, now);
    return { ...state, dug, bonus };
  }
}
