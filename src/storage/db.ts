// IndexedDB storage. All data stays on this device.
import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { GameAnalysis, GameRecord, Library, Puzzle } from '../types';

export const DB_NAME = 'blunder-board';

export interface ActivityDay {
  /** Local date, YYYY-MM-DD. */
  day: string;
  solved: number;
  missed: number;
}

interface Schema extends DBSchema {
  libraries: { key: string; value: Library };
  games: { key: string; value: GameRecord; indexes: { owner: string } };
  analyses: { key: string; value: GameAnalysis };
  puzzles: { key: string; value: Puzzle; indexes: { owner: string; gameId: string } };
  activity: { key: string; value: ActivityDay };
  kv: { key: string; value: unknown };
}

export type StoreName = 'libraries' | 'games' | 'analyses' | 'puzzles' | 'activity' | 'kv';

let connection: Promise<IDBPDatabase<Schema>> | undefined;

export function db(): Promise<IDBPDatabase<Schema>> {
  connection ??= openDB<Schema>(DB_NAME, 1, {
    upgrade(database) {
      database.createObjectStore('libraries', { keyPath: 'id' });
      database.createObjectStore('games', { keyPath: 'id' }).createIndex('owner', 'owner');
      database.createObjectStore('analyses', { keyPath: 'key' });
      const puzzles = database.createObjectStore('puzzles', { keyPath: 'id' });
      puzzles.createIndex('owner', 'owner');
      puzzles.createIndex('gameId', 'gameId');
      database.createObjectStore('activity', { keyPath: 'day' });
      database.createObjectStore('kv');
    },
    terminated() {
      connection = undefined;
    },
  });
  return connection;
}

export async function saveGames(library: Library, games: GameRecord[]): Promise<void> {
  const tx = (await db()).transaction(['libraries', 'games'], 'readwrite');
  await Promise.all([
    tx.objectStore('libraries').put(library),
    ...games.map((game) => tx.objectStore('games').put(game)),
    tx.done,
  ]);
}

export const getLibraries = async () => (await db()).getAll('libraries');
export const getGame = async (id: string) => (await db()).get('games', id);
export const getAnalysis = async (key: string) => (await db()).get('analyses', key);
export const saveAnalysis = async (analysis: GameAnalysis) => void (await (await db()).put('analyses', analysis));

/** Newest first; games without a date go last. */
export async function getGames(owner: string): Promise<GameRecord[]> {
  const games = await (await db()).getAllFromIndex('games', 'owner', owner);
  return games.sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0));
}

export async function getAnalyses(keys: string[]): Promise<Map<string, GameAnalysis>> {
  const tx = (await db()).transaction('analyses');
  const found = await Promise.all(keys.map((key) => tx.store.get(key)));
  return new Map(found.filter((a) => a !== undefined).map((a) => [a.key, a]));
}

export const getPuzzles = async (owner: string) => (await db()).getAllFromIndex('puzzles', 'owner', owner);
export const getGamePuzzles = async (gameId: string) => (await db()).getAllFromIndex('puzzles', 'gameId', gameId);
export const savePuzzle = async (puzzle: Puzzle) => void (await (await db()).put('puzzles', puzzle));

/** Adds puzzles without touching ones that already exist, so practice history is kept. */
export async function addPuzzles(puzzles: Puzzle[]): Promise<number> {
  const tx = (await db()).transaction('puzzles', 'readwrite');
  let added = 0;
  for (const puzzle of puzzles) {
    if (await tx.store.getKey(puzzle.id)) continue;
    await tx.store.put(puzzle);
    added++;
  }
  await tx.done;
  return added;
}

export const getActivity = async () => (await db()).getAll('activity');

export async function recordActivity(day: string, solved: boolean): Promise<void> {
  const tx = (await db()).transaction('activity', 'readwrite');
  const today = (await tx.store.get(day)) ?? { day, solved: 0, missed: 0 };
  await tx.store.put({ ...today, solved: today.solved + (solved ? 1 : 0), missed: today.missed + (solved ? 0 : 1) });
  await tx.done;
}

/** Removes a player's games and puzzles. Analyses go too unless another library still uses them. */
export async function deleteLibrary(owner: string): Promise<void> {
  const tx = (await db()).transaction(['libraries', 'games', 'analyses', 'puzzles'], 'readwrite');
  const games = await tx.objectStore('games').index('owner').getAll(owner);
  await tx.objectStore('libraries').delete(owner);
  for (const game of games) await tx.objectStore('games').delete(game.id);
  const stillUsed = new Set((await tx.objectStore('games').getAll()).map((g) => g.key));
  for (const game of games) if (!stillUsed.has(game.key)) await tx.objectStore('analyses').delete(game.key);
  for (const id of await tx.objectStore('puzzles').index('owner').getAllKeys(owner)) await tx.objectStore('puzzles').delete(id);
  await tx.done;
}

export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}
export const setSetting = async (key: string, value: unknown) => void (await (await db()).put('kv', value, key));

/** Asks the browser not to clear our data when space runs low. */
export async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Not supported everywhere; the app works without it.
  }
}

/** For tests and "delete everything". */
export async function destroyDb(): Promise<void> {
  (await connection)?.close();
  connection = undefined;
  await deleteDB(DB_NAME);
}
