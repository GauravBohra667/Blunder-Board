import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { GameRecord, Puzzle } from '../../src/types';
import { importPgn, nav, openDemo, readStore } from './helpers';

const lichessGame = JSON.stringify({
  id: 'abcd1234', variant: 'standard', speed: 'blitz', status: 'resign', createdAt: 1_760_000_000_000, winner: 'white',
  players: { white: { user: { name: 'Ann', id: 'ann' }, rating: 1500 }, black: { user: { name: 'Bob', id: 'bob' }, rating: 1490 } },
  moves: 'e4 c5 Nf3 d6 d4 cxd4', clocks: [18000, 18000, 17900, 17900, 17800, 17800], clock: { initial: 180, increment: 0 },
});

async function submit(page: Page, name: string) {
  await page.getByLabel(/username/).fill(name);
  await page.getByRole('button', { name: 'Load my games' }).click();
}

test('imports from Lichess and handles mistakes kindly', async ({ page }) => {
  await page.route('https://lichess.org/**', (route) => {
    const url = route.request().url();
    if (url.includes('nobody')) return route.fulfill({ status: 404, json: {} });
    if (url.includes('busy')) return route.fulfill({ status: 429, body: '' });
    if (url.includes('offline')) return route.abort();
    return route.fulfill({ contentType: 'application/x-ndjson', body: `${lichessGame}\n` });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Load my games' }).click();
  await expect(page.getByRole('alert')).toContainText('Type your Lichess username first');
  await submit(page, 'nobody');
  await expect(page.getByRole('alert')).toContainText('We couldn\'t find “nobody” on Lichess');
  await submit(page, 'offline');
  await expect(page.getByRole('alert')).toContainText('Check your connection');
  await submit(page, 'busy');
  await expect(page.getByRole('button', { name: /Try again in \d+s/ })).toBeDisabled();

  await page.reload();
  await submit(page, 'https://lichess.org/@/Ann');
  await expect(page.locator('.game-row')).toHaveCount(1);
  await expect(page.locator('.game-row')).toContainText('Sicilian Defense');
});

test('imports from Chess.com', async ({ page }) => {
  const pgn = '[White "Ann"]\n[Black "Bob"]\n[Result "0-1"]\n[TimeControl "600"]\n\n1. e4 {[%clk 0:09:59]} 1... e5 {[%clk 0:09:58]} 2. Nf3 {[%clk 0:09:50]} 0-1';
  await page.route('https://api.chess.com/**', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('archives')
        ? { archives: ['https://api.chess.com/pub/player/ann/games/2026/01'] }
        : { games: [{ url: 'https://www.chess.com/game/live/1', uuid: 'u1', rules: 'chess', time_class: 'rapid', end_time: 1_767_000_000, pgn, white: { username: 'Ann', rating: 900, result: 'timeout' }, black: { username: 'Bob', rating: 950, result: 'win' } }] },
    }));
  await page.goto('./');
  await page.getByRole('radio', { name: 'Chess.com' }).check();
  await submit(page, 'Ann');
  await expect(page.locator('.game-row')).toContainText(['Bob']);
  await expect(page.locator('.game-row')).toContainText('10+0');
});

test('explains a PGN it can’t read', async ({ page }) => {
  await importPgn(page, 'this is not chess');
  await expect(page.getByRole('alert')).toContainText('couldn\'t read any standard chess games');
});

test('filters games, and offers a way out when nothing matches', async ({ page }) => {
  await openDemo(page);
  await page.getByLabel('Result').selectOption('win');
  await expect(page.locator('.game-row .result').first()).toHaveText('Win');
  await expect(page.locator('.result-loss')).toHaveCount(0);
  await page.getByLabel('Search').fill('zzzz');
  await expect(page.getByRole('heading', { name: 'No games match' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.game-row').first()).toBeVisible();
});

test('empty and missing pages point somewhere useful', async ({ page }) => {
  for (const [path, heading] of [['games', 'No games yet'], ['puzzles', 'No puzzles yet'], ['leaks', 'No games to search'], ['solve', 'Nothing to solve here'], ['review/nope', 'We can’t find that game'], ['nonsense', 'That page isn’t here']]) {
    await page.goto(`./#/${path}`);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.locator('.empty .btn-primary')).toBeVisible();
  }
});

test('backup, delete everything, restore', async ({ page }) => {
  await openDemo(page);
  await nav(page, 'Puzzles').click();
  await page.getByRole('button', { name: /Turn my blunders/ }).click();
  await expect(page.getByRole('button', { name: 'Export puzzles as PGN' })).toBeVisible();
  const [pgn] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export puzzles as PGN' }).click()]);
  const count = (await readStore<Puzzle>(page, 'puzzles')).length;
  expect(readFileSync(await pgn.path(), 'utf8').match(/\[FEN /g)).toHaveLength(count);

  await nav(page, 'Settings').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup' }).click()]);
  const path = await file.path();
  page.on('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByRole('heading', { name: 'Your blunders make the best puzzles.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Carry on with' })).toHaveCount(0);

  await nav(page, 'Settings').click();
  await page.getByLabel('Restore a backup').setInputFiles(path);
  await expect(page.getByText(/Restored \d+ games/)).toBeVisible();
  expect(await readStore(page, 'puzzles')).toHaveLength(count);
  await nav(page, 'Games').click();
  await expect(page.locator('.game-row').first()).toBeVisible();
});

test('settings are remembered', async ({ page }) => {
  await page.goto('./#/settings');
  await page.getByRole('radio', { name: 'Club green' }).check();
  await page.getByLabel('Play sounds').uncheck();
  await page.waitForTimeout(200);
  await page.reload();
  await expect(page.getByLabel('Club green')).toBeChecked();
  await expect(page.getByLabel('Play sounds')).not.toBeChecked();
  await expect(page.locator('.board-green')).toBeVisible();
});

test('makes a summary picture', async ({ page }) => {
  await openDemo(page);
  await nav(page, 'Leaks').click();
  await page.getByRole('button', { name: 'Make a summary picture' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  const [image] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  const bytes = readFileSync(await image.path());
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('keyboard shortcuts move through a game', async ({ page }) => {
  await openDemo(page);
  await nav(page, 'Puzzles').click();
  await page.getByRole('button', { name: /Turn my blunders/ }).click();
  await expect(page.getByRole('heading', { name: 'By game' })).toBeVisible();
  const [puzzle] = await readStore<Puzzle>(page, 'puzzles');
  await page.goto(`./#/review/${encodeURIComponent(puzzle.gameId)}`);
  await expect(page.getByRole('heading', { name: 'Jump to a blunder' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/\/1$/);
  await page.keyboard.press('n');
  await expect(page.getByRole('heading', { name: /was a blunder/ })).toBeVisible();
  await page.keyboard.press('Home');
  await expect(page).toHaveURL(/\/0$/);
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test('every screen passes an accessibility scan and fits the width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDemo(page);
  await nav(page, 'Puzzles').click();
  await page.getByRole('button', { name: /Turn my blunders/ }).click();
  await expect(page.getByRole('heading', { name: 'By game' })).toBeVisible();
  const [puzzle] = await readStore<Puzzle>(page, 'puzzles');
  const game = encodeURIComponent(puzzle.gameId);

  for (const path of ['', 'games', `review/${game}/${puzzle.ply + 1}`, 'puzzles', `solve?set=game&game=${game}`, 'leaks', 'settings']) {
    await page.goto(`./#/${path}`);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('.loading')).toHaveCount(0);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${path}: ${v.id} ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path || 'home'} is wider than the screen`).toBeLessThanOrEqual(0);
  }
});

test('replaces a demo left over from an older version', async ({ page }) => {
  await openDemo(page);
  const [game] = await readStore<GameRecord>(page, 'games');
  await page.evaluate((old) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('blunder-board');
    open.onsuccess = () => {
      const tx = open.result.transaction(['games', 'analyses'], 'readwrite');
      tx.objectStore('games').put({ ...old, sans: ['e4'] });
      tx.objectStore('games').put({ ...old, id: 'demo|demo-9999', key: 'demo-9999' });
      tx.objectStore('analyses').put({ key: 'demo-9999', version: 1, nodes: 1, createdAt: 1, evals: [], candidates: {} });
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), game);
  await openDemo(page);
  const games = await readStore<GameRecord>(page, 'games');
  expect(games.find((g) => g.id === game.id)!.sans).toEqual(game.sans);
  expect(games.some((g) => g.key === 'demo-9999')).toBe(false);
  expect((await readStore<{ key: string }>(page, 'analyses')).some((a) => a.key === 'demo-9999')).toBe(false);
});
