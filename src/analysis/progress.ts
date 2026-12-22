import type { ActivityDay } from '../storage/db';
import type { GameAnalysis, GameRecord } from '../types';
import { judgeGame } from './judge';
import { dayFrom, dayKey } from './srs';

/** Days in a row with at least one puzzle, ending today, or yesterday if today isn't over yet. */
export function streak(activity: ActivityDay[], now: number): { days: number; doneToday: boolean } {
  const active = new Set(activity.filter((d) => d.solved + d.missed > 0).map((d) => d.day));
  const doneToday = active.has(dayKey(now));
  let days = 0;
  for (let back = doneToday ? 0 : 1; active.has(dayKey(dayFrom(now, -back))); back++) days++;
  return { days, doneToday };
}

/** The last few days, oldest first, including days without any puzzles. */
export function recentDays(activity: ActivityDay[], now: number, count = 14): ActivityDay[] {
  const known = new Map(activity.map((d) => [d.day, d]));
  return Array.from({ length: count }, (_, i) => {
    const day = dayKey(dayFrom(now, i - count + 1));
    return known.get(day) ?? { day, solved: 0, missed: 0 };
  });
}

export interface GameTrend {
  game: GameRecord;
  blunders: number;
}

/** Blunders in each analysed game, oldest first. Games without a date are left out. */
export function blunderTrend(games: GameRecord[], analyses: Map<string, GameAnalysis>, count = 30): GameTrend[] {
  return games
    .filter((g) => g.playedAt !== null && analyses.has(g.key))
    .sort((a, b) => a.playedAt! - b.playedAt!)
    .slice(-count)
    .map((game) => ({
      game,
      blunders: judgeGame(game, analyses.get(game.key)!.evals).filter((m) => m.color === game.playerColor && m.label === 'blunder').length,
    }));
}
