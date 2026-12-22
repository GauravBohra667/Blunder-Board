// The demo library: real, public Lichess games (CC0) with the players' names removed.
// They were analysed ahead of time by this app's own code and engine, apart from a few
// left for the visitor to try. See scripts/build-demo.mjs.
import type { GameAnalysis, GameRecord } from '../types';
import { db, deleteLibrary, getGames } from '../storage/db';
import { saveAndOpen } from './index';

export const DEMO_OWNER = 'demo';

/** True when the browser holds a demo from an older version of the app, built from other games. */
export function isOutdated(saved: GameRecord[], current: GameRecord[]): boolean {
  const moves = new Map(current.map((game) => [game.id, game.sans.join(' ')]));
  return saved.some((game) => moves.get(game.id) !== game.sans.join(' '));
}

export async function openDemo(): Promise<void> {
  const { games, analyses } = (await import('../data/demo.json')).default as unknown as { games: GameRecord[]; analyses: GameAnalysis[] };
  // Demo games reuse the same ids, so old analyses and puzzles must not be paired with new games.
  if (isOutdated(await getGames(DEMO_OWNER), games)) await deleteLibrary(DEMO_OWNER);
  const tx = (await db()).transaction('analyses', 'readwrite');
  for (const analysis of analyses) if (!(await tx.store.get(analysis.key))) await tx.store.put(analysis);
  await tx.done;
  await saveAndOpen({ id: DEMO_OWNER, source: 'demo', name: 'Demo player', updatedAt: Date.now() }, games);
}
