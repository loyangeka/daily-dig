/** Core + service tests. Run: node tools/test-core.mjs */
import assert from 'node:assert/strict';
import {
  MAX_DIGS,
  dayKey,
  distanceToChest,
  generateMap,
  prevDayKey,
} from '../build/shared/core.js';
import { GameService } from '../build/server/game.js';
import { MemoryStore } from './memory-store.mjs';

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log(`  ✓ ${name}`); };
const okAsync = async (name, fn) => { await fn(); passed++; console.log(`  ✓ ${name}`); };

// --- Map generation -------------------------------------------------------
ok('same day -> identical map (deterministic)', () => {
  assert.deepEqual(generateMap('2026-12-01'), generateMap('2026-12-01'));
});
ok('map composition: 1 chest, 4 gems, 7 gold, 5 traps, 19 empty', () => {
  const counts = {};
  for (const c of generateMap('2026-12-01')) counts[c] = (counts[c] ?? 0) + 1;
  assert.deepEqual(counts, { chest: 1, gem: 4, gold: 7, trap: 5, empty: 19 });
});
ok('different days -> different maps', () => {
  const a = generateMap('2026-12-01').join(',');
  const b = generateMap('2026-12-02').join(',');
  const c = generateMap('2026-12-03').join(',');
  assert.notEqual(a, b);
  assert.notEqual(b, c);
});
ok('hint: chest tile distance is 0, neighbours are 1', () => {
  const map = generateMap('2026-12-01');
  const chest = map.indexOf('chest');
  assert.equal(distanceToChest(map, chest), 0);
  const row = Math.floor(chest / 6);
  const col = chest % 6;
  if (col > 0) assert.equal(distanceToChest(map, chest - 1), 1);
  if (row > 0) assert.equal(distanceToChest(map, chest - 6), 1);
});
ok('day helpers: prevDayKey crosses month boundary', () => {
  assert.equal(prevDayKey('2026-12-01'), '2026-11-30');
  assert.match(dayKey(new Date('2026-12-01T23:59:00Z')), /2026-12-01/);
});

// --- Game flow ------------------------------------------------------------
const DAY1 = new Date('2026-12-01T10:00:00Z');
const DAY2 = new Date('2026-12-02T10:00:00Z');
const DAY4 = new Date('2026-12-04T10:00:00Z');
const map1 = generateMap('2026-12-01');
const chestAt = map1.indexOf('chest');
const trapAt = map1.indexOf('trap');
const empties = map1.map((c, i) => (c === 'empty' ? i : -1)).filter((i) => i >= 0);

await okAsync('fresh state: 8 digs, score 0, not finished', async () => {
  const g = new GameService(new MemoryStore());
  const s = await g.getState('alice', DAY1);
  assert.equal(s.digsLeft, MAX_DIGS);
  assert.equal(s.score, 0);
  assert.equal(s.finished, false);
  assert.equal(s.map, null);
});
await okAsync('chest dig: 500 + unused-dig bonus, round ends, map revealed', async () => {
  const g = new GameService(new MemoryStore());
  const r = await g.dig('alice', chestAt, DAY1);
  assert.equal(r.dug.content, 'chest');
  assert.equal(r.bonus, 7 * 20);
  assert.equal(r.score, 500 + 140);
  assert.equal(r.finished, true);
  assert.equal(r.foundChest, true);
  assert.ok(Array.isArray(r.map));
  await assert.rejects(() => g.dig('alice', empties[0], DAY1), /finished/);
});
await okAsync('duplicate dig is rejected', async () => {
  const g = new GameService(new MemoryStore());
  await g.dig('bob', empties[0], DAY1);
  await assert.rejects(() => g.dig('bob', empties[0], DAY1), /already_dug/);
});
await okAsync('exactly 8 digs, then no_digs_left / finished', async () => {
  const g = new GameService(new MemoryStore());
  for (let i = 0; i < 8; i++) await g.dig('carol', empties[i], DAY1);
  const s = await g.getState('carol', DAY1);
  assert.equal(s.digsLeft, 0);
  assert.equal(s.finished, true);
});
await okAsync('trap on first dig cannot push score below 0', async () => {
  const g = new GameService(new MemoryStore());
  const r = await g.dig('dave', trapAt, DAY1);
  assert.equal(r.dug.points, -40);
  assert.equal(r.score, 0);
});
await okAsync('heatmap counts every dig; players + leaderboard track scores', async () => {
  const g = new GameService(new MemoryStore());
  await g.dig('erin', empties[0], DAY1);
  await g.dig('frank', empties[0], DAY1);
  await g.dig('frank', chestAt, DAY1);
  const s = await g.getState('erin', DAY1);
  assert.equal(s.heat[empties[0]], 2);
  assert.equal(s.heat[chestAt], 1);
  assert.equal(s.playersToday, 2);
  assert.equal(s.leaderboard[0].user, 'frank');
  assert.equal(s.myRank, 2);
});
await okAsync('streak: consecutive days grow, a skipped day resets', async () => {
  const g = new GameService(new MemoryStore());
  await g.dig('gina', empties[0], DAY1);
  assert.equal((await g.getState('gina', DAY1)).streak, 1);
  await g.dig('gina', empties[0], DAY2);
  assert.equal((await g.getState('gina', DAY2)).streak, 2);
  await g.dig('gina', empties[0], DAY4); // skipped day 3
  assert.equal((await g.getState('gina', DAY4)).streak, 1);
});
await okAsync('bad cell rejected', async () => {
  const g = new GameService(new MemoryStore());
  await assert.rejects(() => g.dig('hank', 99, DAY1), /bad_cell/);
});

console.log(`\nAll ${passed} tests passed.`);
