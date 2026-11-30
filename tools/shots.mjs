/** Screenshot the local harness in 4 states. Run: node tools/shots.mjs */
import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const CHROME =
  '/home/hatch/.cache/puppeteer/chrome-headless-shell/linux-157.0.8103.78/chrome-headless-shell-linux64/chrome-headless-shell';
const OUT = new URL('../../shots/', import.meta.url).pathname;
await mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 430, height: 940, deviceScaleFactor: 2 });
await page.goto('http://127.0.0.1:8932/', { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: `${OUT}1-start.png` });

// Dig 3 tiles.
for (const idx of [7, 14, 21]) {
  await page.evaluate((i) => {
    document.querySelectorAll('#grid .tile')[i].click();
  }, idx);
  await new Promise((r) => setTimeout(r, 450));
}
await page.screenshot({ path: `${OUT}2-midgame.png` });

// Dig until the round ends.
for (let n = 0; n < 10; n++) {
  const done = await page.evaluate(() => !document.getElementById('endcard').hidden);
  if (done) break;
  await page.evaluate(() => {
    const t = document.querySelector('#grid .tile:not(:disabled)');
    if (t) t.click();
  });
  await new Promise((r) => setTimeout(r, 450));
}
await page.screenshot({ path: `${OUT}3-endcard.png`, fullPage: true });

// Community heatmap view.
await page.evaluate(() => document.getElementById('btnHeat').click());
await new Promise((r) => setTimeout(r, 350));
await page.screenshot({ path: `${OUT}4-heatmap.png` });

await browser.close();
console.log('shots saved to', OUT);
