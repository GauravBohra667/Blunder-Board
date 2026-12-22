// Takes the README pictures from a production build, using the demo games.
// Usage: npm run build && node scripts/screenshots.mjs [folder for extra pictures of every screen]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const extra = process.argv[2];
mkdirSync('docs', { recursive: true });
if (extra) mkdirSync(extra, { recursive: true });
const server = await preview({ base: process.env.BASE_PATH ?? '/', preview: { port: 4190, strictPort: true } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });

async function tour(name, options, docs) {
  const page = await browser.newPage({ ...options, reducedMotion: 'reduce' });
  const shot = async (screen) => {
    await page.waitForTimeout(400);
    // The README picture comes first: taking a full-page one scrolls the page.
    if (docs[screen]) await page.screenshot({ path: `docs/${docs[screen]}.png` });
    if (extra) await page.screenshot({ path: join(extra, `${name}-${screen}.png`), fullPage: true });
  };
  await page.goto(url);
  await shot('home');
  await page.getByRole('button', { name: 'Try a demo' }).click();
  await page.getByRole('heading', { name: 'Pick a game to review' }).waitFor();
  await shot('games');
  await page.goto(`${url}#/leaks`);
  await page.locator('.leak').first().waitFor();
  await shot('leaks');
  await page.goto(`${url}#/puzzles`);
  await page.getByRole('button', { name: /Turn my blunders/ }).click();
  await page.getByRole('heading', { name: 'Ready for you now' }).waitFor();
  await shot('puzzles');
  const gameId = await page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open('blunder-board');
    open.onsuccess = () => {
      const all = open.result.transaction('puzzles').objectStore('puzzles').getAll();
      all.onsuccess = () => resolve(all.result.sort((a, b) => b.winBefore - b.winAfter - (a.winBefore - a.winAfter))[0].gameId);
    };
  }));
  await page.goto(`${url}#/review/${encodeURIComponent(gameId)}`);
  await page.locator('.move, .moves button').filter({ hasText: '??' }).first().click();
  await page.getByRole('heading', { name: 'How it gets punished' }).waitFor();
  await shot('review');
  await page.goto(`${url}#/solve?set=game&game=${encodeURIComponent(gameId)}`);
  await page.locator('cg-board piece').first().waitFor();
  await shot('puzzle');
  await page.getByRole('button', { name: 'Show the solution' }).click();
  await shot('solution');
  await page.goto(`${url}#/settings`);
  await shot('settings');
  await page.close();
}

await Promise.all([
  tour('desktop', { viewport: { width: 1280, height: 800 } }, { review: 'review', puzzle: 'puzzle', leaks: 'leaks' }),
  tour('mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, { review: 'mobile' }),
]);
await browser.close();
await server.close();
