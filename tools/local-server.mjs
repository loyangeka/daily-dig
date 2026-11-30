/**
 * Local playtest harness: serves the real client and the real game logic
 * (GameService + MemoryStore) over HTTP, with a few bot diggers seeded so
 * the leaderboard and community heatmap are alive. NOT part of the app.
 *
 * Run: node tools/local-server.mjs  ->  http://127.0.0.1:8932/
 * Your player id comes from ?as=<name> (stored in localStorage by the page
 * URL only for this harness via the `dduser` cookie fallback 'you').
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameService } from '../build/server/game.js';
import { generateMap } from '../build/shared/core.js';
import { MemoryStore } from './memory-store.mjs';

const root = fileURLToPath(new URL('../src/client/', import.meta.url));
const PORT = 8932;

const game = new GameService(new MemoryStore());

// Seed bots: each digs a handful of tiles on today's map.
const bots = ['digger_sam', 'mole_maria', 'pickaxe_pete', 'goldrush_gina', 'shovel_shana'];
{
  const map = generateMap(new Date().toISOString().slice(0, 10));
  const chest = map.indexOf('chest');
  for (const [bi, bot] of bots.entries()) {
    const picks = new Set();
    // One bot is lucky and finds the chest; the rest dig around the map.
    if (bi === 1) picks.add(chest);
    while (picks.size < 4 + bi) picks.add((bi * 7 + picks.size * 11 + 3) % 36);
    for (const cell of picks) {
      try { await game.dig(bot, cell); } catch { /* already finished etc. */ }
    }
  }
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

function userFrom(req) {
  const url = new URL(req.url, 'http://localhost');
  const as = url.searchParams.get('as');
  if (as) return as.replace(/[^a-z0-9_]/gi, '').slice(0, 24) || 'you';
  const cookie = (req.headers.cookie || '').match(/dduser=([a-z0-9_]+)/i);
  return cookie ? cookie[1] : 'you';
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const userId = userFrom(req);
  const json = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  try {
    if (url.pathname === '/api/state') {
      const s = await game.getState(userId);
      json(200, { ...s, me: userId, leaderboard: s.leaderboard.map((e) => ({ ...e, name: e.user })) });
      return;
    }
    if (url.pathname === '/api/dig' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const { cell } = JSON.parse(raw || '{}');
      try {
        const s = await game.dig(userId, Number(cell));
        json(200, { ...s, me: userId, leaderboard: s.leaderboard.map((e) => ({ ...e, name: e.user })) });
      } catch (err) {
        json(400, { error: err.message });
      }
      return;
    }
    const file = url.pathname === '/' ? 'game.html' : url.pathname.slice(1);
    const data = await readFile(join(root, file));
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Daily Dig local harness on http://127.0.0.1:${PORT}/`);
});
