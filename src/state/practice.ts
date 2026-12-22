// Creating puzzles from analysed games and choosing which ones to practise.
import { buildPuzzles, type SkipReason } from '../analysis/puzzles';
import { dayKey, isDue, schedule, type PuzzleResult } from '../analysis/srs';
import { addPuzzles, getAnalyses, getGames, getPuzzles, recordActivity, savePuzzle } from '../storage/db';
import type { GameAnalysis, GameRecord, Puzzle } from '../types';
import { dataChanged } from './app';

export async function makePuzzles(game: GameRecord, analysis: GameAnalysis): Promise<{ count: number; skipped: SkipReason[] }> {
  const { puzzles, skipped } = buildPuzzles(game, analysis);
  await addPuzzles(puzzles);
  dataChanged();
  return { count: puzzles.length, skipped };
}

/** Puzzles that analysed games could still provide. */
export async function unmadePuzzles(owner: string): Promise<Puzzle[]> {
  const games = await getGames(owner);
  const analyses = await getAnalyses(games.map((g) => g.key));
  const existing = new Set((await getPuzzles(owner)).map((p) => p.id));
  const now = Date.now();
  return games.flatMap((game) => {
    const analysis = analyses.get(game.key);
    return analysis ? buildPuzzles(game, analysis, now).puzzles.filter((p) => !existing.has(p.id)) : [];
  });
}

export async function finishPuzzle(puzzle: Puzzle, result: PuzzleResult, now = Date.now()): Promise<Puzzle> {
  const updated = { ...puzzle, review: schedule(puzzle.review, result, now) };
  await savePuzzle(updated);
  await recordActivity(dayKey(now), result !== 'missed');
  dataChanged();
  return updated;
}

/** A daily sitting stays short enough to finish. */
export const SESSION_SIZE = 10;

export interface PuzzleFilter {
  set: string;
  game?: string;
  phase?: string;
}

/** Due puzzles first, then new ones, then the rest. */
export function pickPuzzles(puzzles: Puzzle[], filter: PuzzleFilter, now = Date.now()): Puzzle[] {
  const rank = (p: Puzzle) => (isDue(p.review, now) ? 0 : p.review.status === 'new' ? 1 : p.review.status === 'learning' ? 2 : 3);
  const picked = puzzles
    .filter((p) => {
      switch (filter.set) {
        case 'due': return isDue(p.review, now);
        case 'game': return p.gameId === filter.game;
        case 'phase': return p.phase === filter.phase;
        case 'time-trouble': return p.timeTrouble === true;
        case 'all': return true;
        default: return rank(p) < 2;
      }
    })
    .sort((a, b) => rank(a) - rank(b) || (a.review.due ?? 0) - (b.review.due ?? 0) || b.createdAt - a.createdAt || a.id.localeCompare(b.id, undefined, { numeric: true }));
  return filter.set === 'today' ? picked.slice(0, SESSION_SIZE) : picked;
}
