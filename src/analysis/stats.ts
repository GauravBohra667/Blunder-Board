// Counts behind the Leak Finder. Nothing here draws conclusions; that happens in leaks.ts.
import { openingFamily } from '../import/openings';
import type { Color, GameAnalysis, GameRecord, Phase, TimeClass } from '../types';
import { inTimeTrouble } from './clock';
import { judgeGame } from './judge';
import { winChance } from './winprob';

export interface Results {
  games: GameRecord[];
  wins: number;
  draws: number;
  losses: number;
  /** Points per game, 0-1. */
  score: number;
}

export function resultsOf(games: GameRecord[]): Results {
  const known = games.filter((g) => g.outcome !== 'unknown');
  const count = (outcome: string) => known.filter((g) => g.outcome === outcome).length;
  const [wins, draws, losses] = [count('win'), count('draw'), count('loss')];
  return { games: known, wins, draws, losses, score: known.length ? (wins + draws / 2) / known.length : 0 };
}

function groupBy<K extends string>(games: GameRecord[], key: (game: GameRecord) => K): Map<K, Results> {
  const groups = new Map<K, GameRecord[]>();
  for (const game of games) groups.set(key(game), [...(groups.get(key(game)) ?? []), game]);
  return new Map([...groups].map(([k, list]) => [k, resultsOf(list)]));
}

export interface OpeningResults extends Results {
  name: string;
  color: Color;
}

export interface ImportStats {
  all: Results;
  byColor: Map<Color, Results>;
  byTime: Map<TimeClass, Results>;
  /** Most played first. */
  openings: OpeningResults[];
  lostOnTime: GameRecord[];
}

export function importStats(games: GameRecord[]): ImportStats {
  const openings = [...groupBy(games, (g) => `${g.playerColor}|${openingFamily(g.opening.name)}`)]
    .map(([key, results]) => ({ ...results, color: key.split('|')[0] as Color, name: key.slice(key.indexOf('|') + 1) }))
    .filter((o) => o.games.length > 0)
    .sort((a, b) => b.games.length - a.games.length || a.name.localeCompare(b.name));
  return {
    all: resultsOf(games),
    byColor: groupBy(games, (g) => g.playerColor),
    byTime: groupBy(games, (g) => g.timeClass),
    openings,
    lostOnTime: games.filter((g) => g.outcome === 'loss' && g.termination === 'time'),
  };
}

export interface Rate {
  moves: number;
  blunders: number;
  /** Winning chance thrown away by those blunders, in points. */
  lost: number;
  /** Games with at least one of those blunders. */
  games: GameRecord[];
}

export interface AnalysedStats {
  games: GameRecord[];
  phases: Record<Phase, Rate>;
  /** Only moves with clock data count here. */
  hurried: Rate;
  unhurried: Rate;
  /** Games in which the player was clearly winning at some point... */
  winning: GameRecord[];
  /** ...and the ones among them that weren't won. */
  slipped: GameRecord[];
}

/** Clearly winning: at least this winning chance after two of the player's moves in a row. */
export const WINNING = 85;

const emptyRate = (): Rate => ({ moves: 0, blunders: 0, lost: 0, games: [] });

export function analysedStats(games: GameRecord[], analyses: Map<string, GameAnalysis>): AnalysedStats {
  const stats: AnalysedStats = {
    games: [],
    phases: { opening: emptyRate(), middlegame: emptyRate(), endgame: emptyRate() },
    hurried: emptyRate(),
    unhurried: emptyRate(),
    winning: [],
    slipped: [],
  };

  for (const game of games) {
    const analysis = analyses.get(game.key);
    if (!analysis) continue;
    stats.games.push(game);
    let streak = 0;
    let wasWinning = false;

    for (const move of judgeGame(game, analysis.evals)) {
      if (move.color !== game.playerColor) continue;
      const trouble = inTimeTrouble(game, move.index);
      const rates = [stats.phases[move.phase]];
      if (trouble !== undefined) rates.push(trouble ? stats.hurried : stats.unhurried);
      for (const rate of rates) {
        rate.moves++;
        if (move.label !== 'blunder') continue;
        rate.blunders++;
        rate.lost += move.drop;
        if (!rate.games.includes(game)) rate.games.push(game);
      }
      streak = winChance(analysis.evals[move.index + 1], game.playerColor) >= WINNING ? streak + 1 : 0;
      if (streak >= 2) wasWinning = true;
    }

    if (wasWinning && game.outcome !== 'unknown') {
      stats.winning.push(game);
      if (game.outcome !== 'win') stats.slipped.push(game);
    }
  }
  return stats;
}

export const per100 = (rate: Rate) => (rate.moves ? (rate.blunders / rate.moves) * 100 : 0);
