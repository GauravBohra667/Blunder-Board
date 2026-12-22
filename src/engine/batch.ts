// Analyses several games in the background, one after another.
// The list is saved, so work left over when the page closes can be picked up next time.
import { createStore } from '../state/store';
import { getAnalyses, getGame, getGames, getSetting, setSetting } from '../storage/db';
import type { GameRecord } from '../types';
import { analyse, cancelAnalysis } from './service';

export const BATCH_SIZE = 10;

export type BatchState =
  | { status: 'idle' }
  | { status: 'running'; done: number; total: number; current: GameRecord }
  | { status: 'paused'; left: string[] }
  | { status: 'finished'; done: number; failed: number };

export const batch = createStore<BatchState>({ status: 'idle' });
let stopped = false;

/** The newest games that haven't been analysed, up to the given number. */
export async function pickForBatch(owner: string, limit = BATCH_SIZE): Promise<string[]> {
  const games = await getGames(owner);
  const analysed = await getAnalyses(games.map((g) => g.key));
  return games.filter((g) => !analysed.has(g.key)).slice(0, limit).map((g) => g.id);
}

export async function startBatch(ids: string[]): Promise<void> {
  if (batch.get().status === 'running') return;
  stopped = false;
  let done = 0;
  let failed = 0;
  for (const [i, id] of ids.entries()) {
    await setSetting('batch', ids.slice(i));
    const game = await getGame(id);
    if (!game) continue;
    if (stopped) break;
    batch.set({ status: 'running', done: i, total: ids.length, current: game });
    try {
      await analyse(game, true);
      done++;
    } catch {
      if (stopped) break;
      failed++;
    }
  }
  await setSetting('batch', []);
  batch.set(stopped ? { status: 'idle' } : { status: 'finished', done, failed });
}

export function stopBatch(): void {
  const state = batch.get();
  stopped = true;
  if (state.status === 'running') cancelAnalysis(state.current.key);
}

export async function dismissBatch(): Promise<void> {
  await setSetting('batch', []);
  batch.set({ status: 'idle' });
}

/** On start-up, offers to continue anything unfinished. It never starts by itself. */
export async function loadBatch(): Promise<void> {
  const left = await getSetting<string[]>('batch');
  if (left?.length && batch.get().status === 'idle') batch.set({ status: 'paused', left });
}
