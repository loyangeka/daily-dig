/** Record the ≤60s demo video from the local harness. Run: node tools/capture-video.mjs
 *  Prereq: tools/local-server.mjs running on :8932 with a fresh state.
 *  Dig path is computed from today's real map: hint, hint, gem, gold, trap, chest. */
import puppeteer from 'puppeteer-core';
import { mkdir, rm } from 'node:fs/promises';
import { generateMap } from '../build/shared/core.js';

const CHROME =
  '/home/hatch/.cache/puppeteer/chrome-headless-shell/linux-157.0.8103.78/chrome-headless-shell-linux64/chrome-headless-shell';
const FRAMES = new URL('../video/frames/', import.meta.url).pathname;
await rm(FRAMES, { recursive: true, force: true });
await mkdir(FRAMES, { recursive: true });

// --- Pick a dramatic dig order from today's actual map --------------------
const day = new Date().toISOString().slice(0, 10);
const map = generateMap(day);
const chest = map.indexOf('chest');
const dist = (i) =>
  Math.abs(((i / 6) | 0) - ((chest / 6) | 0)) + Math.abs((i % 6) - (chest % 6));
const empties = map
  .map((c, i) => ({ c, i }))
  .filter((x) => x.c === 'empty')
  .sort((a, b) => dist(b.i) - dist(a.i));
const gem = map.indexOf('gem');
const gold = map.indexOf('gold');
const trap = map.indexOf('trap');
const digOrder = [empties[2].i, empties[6].i, gem, gold, trap, chest];
console.log('day', day, 'chest', chest, 'dig order', digOrder.join(','));

// --- Recording helpers ------------------------------------------------------
const browser = await puppeteer.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 430, height: 940, deviceScaleFactor: 2 });

let frame = 0;
const shot = async () => {
  frame += 1;
  await page.screenshot({
    path: `${FRAMES}${String(frame).padStart(5, '0')}.png`,
  });
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Capture frames for `seconds`, firing `act` once after `actAt` seconds. */
async function scene(seconds, act = null, actAt = 0) {
  const end = Date.now() + seconds * 1000;
  let acted = false;
  while (Date.now() < end) {
    const t0 = Date.now();
    if (act && !acted && t0 >= end - seconds * 1000 + actAt * 1000) {
      acted = true;
      await act();
    }
    await shot();
    const dt = Date.now() - t0;
    if (dt < 160) await sleep(160 - dt);
  }
}
const setCaption = (text) =>
  page.evaluate((t) => {
    let bar = document.getElementById('capbar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'capbar';
      bar.style.cssText =
        'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:rgba(12,10,8,.93);' +
        'color:#fff;font:600 21px/1.35 system-ui,sans-serif;text-align:center;' +
        'padding:16px 20px 20px;border-top:3px solid #f5b942;';
      document.body.appendChild(bar);
    }
    bar.textContent = t;
  }, text);
const clickTile = (i) =>
  page.evaluate((idx) => {
    document.querySelectorAll('#grid .tile')[idx].click();
  }, i);
const scrollTo = (id) =>
  page.evaluate((elId) => {
    document.getElementById(elId)?.scrollIntoView({ block: 'center' });
  }, id);

// --- Scenes -------------------------------------------------------------------
const fileUrl = (p) => new URL(p, import.meta.url).href;

await page.goto(fileUrl('../video/title.html'), { waitUntil: 'load' });
await scene(3.5);

await page.goto('http://127.0.0.1:8932/', { waitUntil: 'networkidle0' });
await sleep(500);
await setCaption('A fresh 6×6 map drops daily at 00:00 UTC — the whole subreddit digs the same ground');
await scene(5);

await setCaption('Dug an empty tile? It tells you exactly how far the chest is');
await scene(5.5, () => clickTile(digOrder[0]), 1.2);

await setCaption('Use the distance hints to triangulate the chest');
await scene(5, () => clickTile(digOrder[1]), 1.2);

await setCaption('Gems +50 · Gold +30 — every tile counts');
await scene(3.4, () => clickTile(digOrder[2]), 1.0);
await scene(3.2, () => clickTile(digOrder[3]), 0.8);

await setCaption('Careful — traps cost you 40 points');
await scene(4.5, () => clickTile(digOrder[4]), 1.2);

await setCaption('CHEST! +500 — plus +20 for every dig you saved');
await scene(7, () => clickTile(digOrder[5]), 1.5);
await scrollTo('endcard');
await scene(1.5);

await setCaption('Daily leaderboard, ranks and streaks');
await scrollTo('board');
await scene(5);

await setCaption('Community heatmap — see where everyone dug today');
await scrollTo('endcard');
await scene(1.2);
await scene(4.5, () => page.evaluate(() => document.getElementById('btnHeat').click()), 0.6);

await setCaption('Copy your result and flex it in the comments');
await scene(4, () => page.evaluate(() => document.getElementById('btnCopy').click()), 0.8);

await page.goto(fileUrl('../video/outro.html'), { waitUntil: 'load' });
await scene(4);

await browser.close();
console.log('frames:', frame);
