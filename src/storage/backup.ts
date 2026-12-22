// Saves everything to one JSON file and reads it back. This is also how to move between devices.
import { validateFen } from 'chess.js';
import type { GameAnalysis, GameRecord, Library, Puzzle } from '../types';
import { db, type ActivityDay, type StoreName } from './db';

const FORMAT = 'blunder-board-backup';
const VERSION = 1;
const STORES = ['libraries', 'games', 'analyses', 'puzzles', 'activity'] as const satisfies StoreName[];

export interface Backup {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  libraries: Library[];
  games: GameRecord[];
  analyses: GameAnalysis[];
  puzzles: Puzzle[];
  activity: ActivityDay[];
}

export class BackupError extends Error {}

export async function exportBackup(now = new Date()): Promise<Backup> {
  const tx = (await db()).transaction([...STORES]);
  const [libraries, games, analyses, puzzles, activity] = await Promise.all([
    tx.objectStore('libraries').getAll(), tx.objectStore('games').getAll(), tx.objectStore('analyses').getAll(),
    tx.objectStore('puzzles').getAll(), tx.objectStore('activity').getAll(),
  ]);
  return { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), libraries, games, analyses, puzzles, activity };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isMoves = (v: unknown) => Array.isArray(v) && v.every((m) => typeof m === 'string');
const isEval = (v: unknown) => isObject(v) && isMoves(v.pv);

/** Checks the parts the app relies on, so a damaged file can't break it later. */
const CHECKS: Record<(typeof STORES)[number], (v: Record<string, unknown>) => boolean> = {
  libraries: (v) => isText(v.id) && isText(v.name) && isText(v.source),
  games: (v) =>
    isText(v.id) && isText(v.key) && isText(v.owner) && isMoves(v.sans) && isObject(v.white) && isObject(v.black) &&
    isObject(v.opening) && isText(v.opening.name) && (v.playerColor === 'white' || v.playerColor === 'black') &&
    // Links are shown as clickable, so only accept ordinary web addresses.
    (v.url === undefined || (isText(v.url) && /^https:\/\//.test(v.url))),
  analyses: (v) => isText(v.key) && Array.isArray(v.evals) && v.evals.every(isEval) && isObject(v.candidates),
  puzzles: (v) =>
    isText(v.id) && isText(v.gameId) && isText(v.owner) && isText(v.fen) && validateFen(v.fen).ok && isText(v.playedUci) &&
    isMoves(v.refutation) && isObject(v.review) && Array.isArray(v.candidates) && v.candidates.length > 0 &&
    v.candidates.every((c) => isObject(c) && isText(c.uci) && isEval(c.eval)),
  activity: (v) => isText(v.day) && typeof v.solved === 'number' && typeof v.missed === 'number',
};

export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('That file isn’t a Blunder Board backup.');
  }
  if (!isObject(data) || data.format !== FORMAT) throw new BackupError('That file isn’t a Blunder Board backup.');
  if (typeof data.version !== 'number' || data.version > VERSION) {
    throw new BackupError('That backup comes from a newer version of Blunder Board. Reload the page and try again.');
  }
  for (const store of STORES) {
    const list = data[store];
    if (!Array.isArray(list) || !list.every((v) => isObject(v) && CHECKS[store](v))) {
      throw new BackupError('That backup is damaged, so nothing was changed.');
    }
  }
  return data as unknown as Backup;
}

/** Merges a backup into what's here. For puzzles and practice days, the side with more practice wins. */
export async function importBackup(backup: Backup): Promise<{ games: number; puzzles: number }> {
  const tx = (await db()).transaction([...STORES], 'readwrite');
  const puzzles = tx.objectStore('puzzles');
  const activity = tx.objectStore('activity');
  for (const library of backup.libraries) await tx.objectStore('libraries').put(library);
  for (const game of backup.games) await tx.objectStore('games').put(game);
  for (const analysis of backup.analyses) await tx.objectStore('analyses').put(analysis);
  for (const puzzle of backup.puzzles) {
    const existing = await puzzles.get(puzzle.id);
    if (!existing || (puzzle.review.lastAt ?? 0) >= (existing.review.lastAt ?? 0)) await puzzles.put(puzzle);
  }
  for (const day of backup.activity) {
    const existing = await activity.get(day.day);
    if (!existing || day.solved + day.missed > existing.solved + existing.missed) await activity.put(day);
  }
  await tx.done;
  return { games: backup.games.length, puzzles: backup.puzzles.length };
}
