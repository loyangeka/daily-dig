import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import type { UiResponse } from '@devvit/web/shared';
import { GameService, type DigResult, type GameState, type Store } from './game.js';

/** Adapt the Devvit Redis client to the small Store interface GameService needs. */
const store: Store = {
  async hGetAll(key) {
    return (await redis.hGetAll(key)) ?? {};
  },
  async hSet(key, fields) {
    await redis.hSet(key, fields);
  },
  async hIncrBy(key, field, by) {
    return await redis.hIncrBy(key, field, by);
  },
  async zAdd(key, member, score) {
    await redis.zAdd(key, { member, score });
  },
  async zTop(key, n) {
    const rows = await redis.zRange(key, 0, n - 1, { reverse: true, by: 'rank' });
    return rows.map((r) => ({ member: r.member, score: r.score }));
  },
  async zRank(key, member) {
    // Redis dialects disagree on reverse-rank semantics; compute from a full
    // descending listing so the result is unambiguous. -1 = not on the board.
    const rows = await redis.zRange(key, 0, -1, { reverse: true, by: 'rank' });
    return rows.findIndex((r) => r.member === member);
  },
  async zCount(key) {
    return await redis.zCard(key);
  },
  async expire(key, seconds) {
    await redis.expire(key, seconds);
  },
};

const game = new GameService(store);

const nameCache = new Map<string, string>();

async function usernameFor(userId: string): Promise<string> {
  const cached = nameCache.get(userId);
  if (cached) return cached;
  let name = 'a digger';
  try {
    const user = await reddit.getUserById(userId as `t2_${string}`);
    if (user) name = user.username;
  } catch {
    // keep the fallback — a missing name must never break the board
  }
  nameCache.set(userId, name);
  return name;
}

type Enriched<T extends GameState> = T & {
  leaderboard: { user: string; score: number; name: string }[];
  me: string;
};

/** Add display names to the leaderboard and mark who "me" is for highlighting. */
async function enrich<T extends GameState>(state: T, userId: string): Promise<Enriched<T>> {
  const leaderboard = await Promise.all(
    state.leaderboard.map(async (e) => ({ ...e, name: await usernameFor(e.user) })),
  );
  return { ...state, leaderboard, me: userId };
}

function requireUserId(): string {
  const userId = context.userId;
  if (!userId) throw new Error('No signed-in user in context — open the game from a Reddit post.');
  if (!context.postId) throw new Error('No post in context.');
  return userId;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong at the dig site.';
}

function postTitle(): string {
  const label = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  return `⛏️ Daily Dig — ${label}: 8 digs, one chest. Where are you digging?`;
}

const app = new Hono();
const api = new Hono();

api.get('/state', async (c) => {
  try {
    const userId = requireUserId();
    return c.json(await enrich(await game.getState(userId), userId));
  } catch (err) {
    return c.json({ error: errorMessage(err) }, 400);
  }
});

api.post('/dig', async (c) => {
  try {
    const userId = requireUserId();
    const body = (await c.req.json().catch(() => ({}))) as { cell?: unknown };
    if (typeof body.cell !== 'number') throw new Error('Missing cell.');
    const result: DigResult = await game.dig(userId, body.cell);
    return c.json(await enrich(result, userId));
  } catch (err) {
    return c.json({ error: errorMessage(err) }, 400);
  }
});

const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await reddit.submitCustomPost({ title: postTitle() });
    return c.json<UiResponse>(
      { navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` },
      200,
    );
  } catch (err) {
    console.error(`Error creating Daily Dig post: ${err}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

const internal = new Hono();
internal.route('/menu', menu);

app.route('/api', api);
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
