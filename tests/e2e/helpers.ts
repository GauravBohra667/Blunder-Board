import { expect, type Page } from '@playwright/test';
import type { Puzzle } from '../../src/types';

export const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

export async function openDemo(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Try a demo' }).click();
  await expect(page.getByRole('heading', { name: 'Pick a game to review' })).toBeVisible();
}

export async function importPgn(page: Page, pgn: string) {
  await page.goto('./');
  await page.getByRole('radio', { name: 'PGN' }).check();
  await page.getByLabel('Paste one or more games').fill(pgn);
  await page.getByRole('button', { name: 'Read these games' }).click();
}

/** Reads a whole object store from the page's database. */
export const readStore = <T>(page: Page, store: string) =>
  page.evaluate(
    (name) =>
      new Promise<unknown[]>((resolve, reject) => {
        const open = indexedDB.open('blunder-board');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction(name).objectStore(name).getAll();
          all.onsuccess = () => {
            resolve(all.result);
            open.result.close();
          };
        };
      }),
    store,
  ) as Promise<T[]>;

/** The puzzle currently on the board, found through the position's description. */
export async function currentPuzzle(page: Page): Promise<Puzzle> {
  const href = await page.evaluate(() => location.hash);
  const game = new URLSearchParams(href.split('?')[1]).get('game');
  const text = await page.locator('.solve-head p').innerText();
  const move = Number(/Move (\d+)/.exec(text)![1]);
  const puzzles = await readStore<Puzzle>(page, 'puzzles');
  return puzzles.find((p) => p.gameId === game && Math.ceil((p.ply + 1) / 2) === move)!;
}

/** Centre of a square, for real mouse and touch input. */
export async function squareAt(page: Page, square: string, orientation: 'white' | 'black') {
  const box = (await page.locator('cg-board').boundingBox())!;
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const [x, y] = orientation === 'white' ? [file, 7 - rank] : [7 - file, rank];
  return { x: box.x + ((x + 0.5) * box.width) / 8, y: box.y + ((y + 0.5) * box.height) / 8 };
}

/** Scholar's mate: short, with one clear blunder (3...Nf6) for Black. */
export const MATE = `[Event "Club night"]
[White "Ann"]
[Black "Bob"]
[Result "1-0"]
[Date "2026.01.05"]
[TimeControl "300+0"]

1. e4 {[%clk 0:05:00]} e5 {[%clk 0:05:00]} 2. Qh5 {[%clk 0:04:58]} Nc6 {[%clk 0:04:50]} 3. Bc4 {[%clk 0:04:55]} Nf6 {[%clk 0:04:48]} 4. Qxf7# {[%clk 0:04:50]} 1-0
`;
