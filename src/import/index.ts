// Saves imported games as a library and opens it.
import type { GameRecord, Library, Source } from '../types';
import { openLibrary } from '../state/app';
import { requestPersistence, saveGames } from '../storage/db';
import { fetchChesscomGames } from './chesscom';
import { ImportError } from './errors';
import { fetchLichessGames, type FetchGamesOptions } from './lichess';

export type Site = 'lichess' | 'chesscom';
export const SITE_NAMES: Record<Source, string> = { lichess: 'Lichess', chesscom: 'Chess.com', pgn: 'PGN', demo: 'Demo' };

/** Accepts a plain username or a pasted profile link. */
export function cleanUsername(input: string): string {
  return input.trim().replace(/^https?:\/\/\S+?\/(?:@|member)\//, '').replace(/^@/, '').replace(/[/?#].*$/, '');
}

export async function importFromSite(site: Site, username: string, options: FetchGamesOptions): Promise<number> {
  const games = site === 'lichess' ? await fetchLichessGames(username, options) : await fetchChesscomGames(username, options);
  if (!games.length) {
    const filtered = options.timeClasses.length > 0;
    throw new ImportError(
      'empty',
      filtered
        ? `We found ${username} on ${SITE_NAMES[site]}, but no games with that time control. Try “Any”.`
        : `We found ${username} on ${SITE_NAMES[site]}, but no recent standard games to review.`,
    );
  }
  const own = games[0].playerColor === 'white' ? games[0].white : games[0].black;
  await saveAndOpen({ id: games[0].owner, source: site, name: own.name, updatedAt: Date.now() }, games);
  return games.length;
}

export async function saveAndOpen(library: Library, games: GameRecord[]): Promise<void> {
  await saveGames(library, games);
  void requestPersistence();
  await openLibrary(library.id);
}
