import { expect, test } from '@playwright/test';
import type { Puzzle } from '../../src/types';
import { currentPuzzle, importPgn, MATE, nav, openDemo, readStore, squareAt } from './helpers';

test('demo to review to puzzle to leaks', async ({ page, isMobile, baseURL }) => {
  const home = new URL(baseURL!).origin;
  const outside: string[] = [];
  const problems: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(home) && /^http/.test(r.url())) outside.push(r.url()); });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });

  await openDemo(page);
  // Pick an analysed game that has puzzles.
  await nav(page, 'Puzzles').click();
  await page.getByRole('button', { name: /Turn my blunders into \d+ puzzles/ }).click();
  await expect(page.getByRole('heading', { name: 'Ready for you now' })).toBeVisible();
  const [first] = await readStore<Puzzle>(page, 'puzzles');

  // Review: jump to the blunder and see what was better.
  await page.goto(`./#/review/${encodeURIComponent(first.gameId)}`);
  await page.getByRole('button', { name: new RegExp(`${first.playedSan.replace(/[+#]/g, '\\$&')}\\?\\?`) }).first().click();
  await expect(page.getByRole('heading', { name: /was a blunder/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How it gets punished' })).toBeVisible();
  await expect(page.locator('.board-frame')).toBeInViewport();
  await page.getByRole('radio', { name: 'What was better' }).check();
  await page.locator('.line-move').first().click();
  await expect(page.getByRole('button', { name: 'Back to the game' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Solve: repeat the mistake, take hints, then play the best move on the board.
  await page.getByRole('link', { name: /Practise .* from this game/ }).click();
  await expect(page.locator('cg-board piece').first()).toBeVisible();
  const puzzle = await currentPuzzle(page);
  await page.getByLabel('Or type a move').fill(puzzle.playedSan);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(`${puzzle.playedSan} is what you played in the game`)).toBeVisible();
  await page.getByRole('button', { name: 'Give me a hint' }).click();
  await page.getByRole('button', { name: 'Another hint' }).click();
  await expect(page.getByText(/Try moving your/)).toBeVisible();

  const best = puzzle.candidates[0].uci;
  await page.locator('cg-board').scrollIntoViewIfNeeded();
  const from = await squareAt(page, best.slice(0, 2), puzzle.color);
  const to = await squareAt(page, best.slice(2, 4), puzzle.color);
  if (isMobile) {
    await page.touchscreen.tap(from.x, from.y);
    await page.touchscreen.tap(to.x, to.y);
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  }
  if (best.length > 4) await page.getByRole('button', { name: 'queen' }).click();
  await expect(page.getByRole('heading', { name: 'That’s the move' })).toBeVisible();
  await expect(page.getByRole('row', { name: /In the game/ })).toContainText(puzzle.playedSan);
  await expect(page.getByText('comes back tomorrow')).toBeVisible();
  const saved = (await readStore<Puzzle>(page, 'puzzles')).find((p) => p.id === puzzle.id)!;
  expect(saved.review).toMatchObject({ status: 'learning', stage: 0, attempts: 1 });

  // Leaks: evidence, sample size and a link to the games behind it.
  await nav(page, 'Leaks').click();
  const leak = page.locator('.leak').first();
  await expect(leak).toContainText(/Based on .*\d+/);
  await leak.getByRole('link', { name: /See \d+ games?/ }).click();
  await expect(page.getByText('These are the games behind this leak.')).toBeVisible();

  expect(outside, 'nothing should be requested from other sites').toEqual([]);
  expect(problems).toEqual([]);
});

test('analyses a pasted game with the real engine, then makes and solves its puzzle by keyboard', async ({ page }) => {
  await importPgn(page, MATE);
  await page.getByLabel('Which player are you?').selectOption('Bob');
  await page.getByRole('button', { name: 'Use these games' }).click();
  await page.locator('.game-row').first().click();
  await expect(page.getByRole('progressbar', { name: 'Analysis progress' })).toBeVisible();
  await page.getByRole('button', { name: 'Turn my blunders into puzzles' }).click({ timeout: 45_000 });

  await page.getByLabel('Or type a move').fill('Ke7');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/isn’t quite it/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Or type a move').fill('Nf9');
  await page.keyboard.press('Enter');
  await expect(page.getByText('isn’t a legal move here')).toBeVisible();
  await page.getByLabel('Or type a move').fill('g6');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'That’s the move' })).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Good session' })).toBeVisible();

  // The second visit uses the saved analysis: no progress bar.
  await nav(page, 'Games').click();
  await expect(page.getByText('✓ Analysed')).toBeVisible();
  await page.locator('.game-row').first().click();
  await expect(page.getByRole('heading', { name: 'Jump to a blunder' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
});

test('an analysis can be cancelled and started again', async ({ page }) => {
  await openDemo(page);
  await page.locator('.game-row').first().click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Analyse this game' }).click();
  await expect(page.getByText(/Checking move [2-9]/)).toBeVisible({ timeout: 30_000 });
});

test('background analysis runs while you do something else, and offers to resume after a reload', async ({ page }) => {
  const games = ['e6', 'd6', 'a6'].map((m, i) => MATE.replace('2026.01.05', `2026.01.0${i + 1}`).replace('2. Qh5 {[%clk 0:04:58]} Nc6 {[%clk 0:04:50]} 3. Bc4 {[%clk 0:04:55]} Nf6 {[%clk 0:04:48]} 4. Qxf7# {[%clk 0:04:50]} 1-0', `2. Nf3 ${m === 'e6' ? 'Nc6' : m} 3. Bc4 h6 4. O-O a5 0-1`).replace('[Result "1-0"]', '[Result "0-1"]')).join('\n');
  await importPgn(page, games);
  await page.getByLabel('Which player are you?').selectOption('Ann');
  await page.getByRole('button', { name: 'Use these games' }).click();
  await page.getByRole('button', { name: 'Analyse my last 3 games' }).click();
  await nav(page, 'Settings').click();
  await expect(page.getByText(/Analysing game \d of 3/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/left to analyse from last time/)).toBeVisible();
  await page.getByRole('button', { name: 'Carry on' }).click();
  await expect(page.getByText(/games? analysed\./)).toBeVisible({ timeout: 45_000 });
  await page.getByRole('link', { name: 'See your leaks' }).click();
  await expect(page.getByText('3 games, 3 analysed')).toBeVisible();
  await expect(page.getByText('We’d rather say nothing than guess.')).toBeVisible();
});
