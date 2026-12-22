import { findLeaks } from '../analysis/leaks';
import { analysedStats, importStats } from '../analysis/stats';
import { getAnalyses, getGames, getPuzzles } from '../storage/db';

/** Everything the Leak Finder needs, worked out from saved data. */
export async function loadLeaks(owner: string) {
  const games = await getGames(owner);
  const [analyses, puzzles] = await Promise.all([getAnalyses(games.map((g) => g.key)), getPuzzles(owner)]);
  const imported = importStats(games);
  const analysed = analysedStats(games, analyses);
  return { games, analyses, puzzles, imported, analysed, report: findLeaks(imported, analysed, games.length) };
}
