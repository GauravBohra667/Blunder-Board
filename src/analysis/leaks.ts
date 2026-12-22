// Turns the counts into at most three "leaks". The rules lean towards saying nothing:
//  - every kind of leak needs a minimum sample,
//  - the gap must be big enough to matter and unlikely to be chance alone,
//  - anything less than a clear pattern is labelled an early sign.
import type { GameRecord, Phase } from '../types';
import { per100, type AnalysedStats, type ImportStats, type Rate, type Results } from './stats';

export type LeakKind = 'opening' | 'color' | 'time-control' | 'time-trouble' | 'lost-on-time' | 'phase' | 'slipped-wins';

export interface Leak {
  id: string;
  kind: LeakKind;
  title: string;
  /** What we saw, in numbers. */
  evidence: string;
  sample: string;
  strength: 'clear' | 'early';
  advice: string;
  games: GameRecord[];
  /** Practise link, when puzzles of this kind can exist. */
  puzzles?: { set: string; phase?: Phase };
  /** Rough points lost per 100 games. Only used to put leaks in order. */
  cost: number;
}

export interface LeakReport {
  leaks: Leak[];
  /** What couldn't be judged yet, and what it would take. */
  gaps: string[];
}

export const NEEDED = {
  openingGames: 8,
  colorGames: 15,
  timeControlGames: 10,
  rateMoves: 40,
  rateBlunders: 4,
  analysedGames: 5,
  winningGames: 5,
  losses: 10,
} as const;

/** z-scores: about 90% one-sided for an early sign, 99% for a clear pattern. Strict, because many openings are compared at once. */
const EARLY = 1.28;
const CLEAR = 2.33;
const CLEAR_GAMES = 20;

const MIN_SCORE_GAP = 0.1;
const MIN_RATE_RATIO = 1.4;
/** White scores a few points better at every level, so that much of a gap is normal. */
const WHITE_EDGE = 0.04;
/** Nobody converts every winning position. */
const NORMAL_SLIP = 0.15;
/** Not every game lost on time was there to be saved. */
const TIME_LOSS_VALUE = 0.35;

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** How surprising a gap between two average scores is. */
function scoreZ(low: Results, high: Results, allowance = 0): number {
  const variance = (r: Results) => {
    // One imaginary win and loss keep tiny or one-sided samples from looking certain.
    const n = r.games.length + 2;
    const mean = (r.wins + 1 + r.draws / 2) / n;
    return ((r.wins + 1 + r.draws / 4) / n - mean * mean) / n;
  };
  return (high.score - low.score - allowance) / Math.sqrt(variance(low) + variance(high));
}

/** How surprising a gap between two blunder rates is. */
function rateZ(high: Rate, low: Rate): number {
  const pooled = (high.blunders + low.blunders + 1) / (high.moves + low.moves + 2);
  return (high.blunders / high.moves - low.blunders / low.moves) / Math.sqrt(pooled * (1 - pooled) * (1 / high.moves + 1 / low.moves));
}

function without(all: Results, part: Results): Results {
  const wins = all.wins - part.wins;
  const draws = all.draws - part.draws;
  const losses = all.losses - part.losses;
  const n = wins + draws + losses;
  return { games: all.games.filter((g) => !part.games.includes(g)), wins, draws, losses, score: n ? (wins + draws / 2) / n : 0 };
}

const merge = (rates: Rate[]): Rate => rates.reduce((a, b) => ({ moves: a.moves + b.moves, blunders: a.blunders + b.blunders, lost: a.lost + b.lost, games: [...new Set([...a.games, ...b.games])] }));

export function findLeaks(imported: ImportStats, analysed: AnalysedStats, analysable: number): LeakReport {
  const found: Leak[] = [];
  const gaps: string[] = [];
  const total = imported.all.games.length;
  const strengthOf = (z: number, enough: boolean): Leak['strength'] => (z >= CLEAR && enough ? 'clear' : 'early');

  // Openings: each against the rest of the player's games.
  const enough = imported.openings.filter((o) => o.games.length >= NEEDED.openingGames);
  for (const opening of enough) {
    const rest = without(imported.all, opening);
    if (rest.games.length < NEEDED.openingGames) continue;
    const gap = rest.score - opening.score;
    const z = scoreZ(opening, rest);
    if (gap < MIN_SCORE_GAP || z < EARLY) continue;
    const side = opening.color === 'white' ? 'White' : 'Black';
    found.push({
      id: `opening-${opening.color}-${opening.name.toLowerCase().replace(/[^a-z]+/g, '-')}`,
      kind: 'opening',
      title: `The ${opening.name} as ${side}`,
      evidence: `You score ${percent(opening.score)} here, against ${percent(rest.score)} in your other games.`,
      sample: `${opening.games.length} games: ${opening.wins} won, ${opening.draws} drawn, ${opening.losses} lost`,
      strength: strengthOf(z, opening.games.length >= CLEAR_GAMES),
      advice: 'Review two or three of these losses and look for the moment they turn.',
      games: opening.games,
      cost: (gap * opening.games.length * 100) / total,
    });
  }
  if (!enough.length) gaps.push(`Openings: no opening has ${NEEDED.openingGames} games yet. Import more games to compare them.`);

  // Colour.
  const white = imported.byColor.get('white');
  const black = imported.byColor.get('black');
  if (white && black && white.games.length >= NEEDED.colorGames && black.games.length >= NEEDED.colorGames) {
    const blackWeaker = white.score - black.score > WHITE_EDGE;
    const [weak, strong, name, other] = blackWeaker ? [black, white, 'Black', 'White'] : [white, black, 'White', 'Black'];
    const allowance = blackWeaker ? WHITE_EDGE : -WHITE_EDGE;
    const gap = strong.score - weak.score - allowance;
    const z = scoreZ(weak, strong, allowance);
    if (gap >= MIN_SCORE_GAP && z >= EARLY) {
      found.push({
        id: `color-${name.toLowerCase()}`,
        kind: 'color',
        title: `Playing as ${name}`,
        evidence: `You score ${percent(weak.score)} as ${name} and ${percent(strong.score)} as ${other}. White usually does only slightly better.`,
        sample: `${weak.games.length} games as ${name}, ${strong.games.length} as ${other}`,
        strength: strengthOf(z, weak.games.length >= CLEAR_GAMES),
        advice: `Pick one reliable set-up as ${name} and stick with it for a while.`,
        games: weak.games,
        cost: (gap * weak.games.length * 100) / total,
      });
    }
  } else gaps.push(`White and Black: needs ${NEEDED.colorGames} games with each colour. You have ${white?.games.length ?? 0} and ${black?.games.length ?? 0}.`);

  // Time controls: each against the others.
  for (const [timeClass, results] of imported.byTime) {
    const rest = without(imported.all, results);
    if (timeClass === 'unknown' || results.games.length < NEEDED.timeControlGames || rest.games.length < NEEDED.timeControlGames) continue;
    const gap = rest.score - results.score;
    const z = scoreZ(results, rest);
    if (gap < MIN_SCORE_GAP || z < EARLY) continue;
    found.push({
      id: `time-control-${timeClass}`,
      kind: 'time-control',
      title: `${timeClass[0].toUpperCase()}${timeClass.slice(1)} games`,
      evidence: `You score ${percent(results.score)} in ${timeClass}, against ${percent(rest.score)} at other speeds.`,
      sample: `${results.games.length} ${timeClass} games, ${rest.games.length} others`,
      strength: strengthOf(z, results.games.length >= CLEAR_GAMES),
      advice: 'If you’re playing to improve, spend more of your games at the speed that suits you.',
      games: results.games,
      cost: (gap * results.games.length * 100) / total,
    });
  }

  // Losing on time.
  const onTime = imported.lostOnTime.length;
  if (imported.all.losses >= NEEDED.losses) {
    const share = onTime / imported.all.losses;
    if (onTime >= 4 && share >= 0.25) {
      found.push({
        id: 'lost-on-time',
        kind: 'lost-on-time',
        title: 'Losing on time',
        evidence: `${percent(share)} of your losses came from running out of time.`,
        sample: `${onTime} of ${imported.all.losses} losses`,
        strength: imported.all.losses >= CLEAR_GAMES && onTime >= 8 ? 'clear' : 'early',
        advice: 'Try a time control with a few seconds added per move, or make simple moves faster.',
        games: imported.lostOnTime,
        cost: (onTime * TIME_LOSS_VALUE * 100) / total,
      });
    }
  }

  // Everything below needs engine analysis.
  const games = analysed.games.length;
  if (games < NEEDED.analysedGames) {
    const missing = NEEDED.analysedGames - games;
    gaps.push(
      analysable > games
        ? `Blunders, time trouble and slipped wins: analyse ${missing} more ${missing === 1 ? 'game' : 'games'} to see these.`
        : `Blunders, time trouble and slipped wins: these need at least ${NEEDED.analysedGames} analysed games. Import more to see them.`,
    );
  } else {
    const compare = (high: Rate, low: Rate, leak: Omit<Leak, 'evidence' | 'sample' | 'strength' | 'games' | 'cost'>, where: string, elsewhere: string) => {
      const ratio = low.blunders ? per100(high) / per100(low) : Infinity;
      const z = rateZ(high, low);
      if (high.blunders < NEEDED.rateBlunders || ratio < MIN_RATE_RATIO || z < EARLY) return;
      const extra = high.blunders - (low.blunders / low.moves) * high.moves;
      found.push({
        ...leak,
        evidence: `You blunder ${per100(high).toFixed(1)} times per 100 moves ${where}, against ${per100(low).toFixed(1)} ${elsewhere}.`,
        sample: `${high.blunders} blunders in ${high.moves} moves, from ${games} analysed games`,
        strength: strengthOf(z, games >= CLEAR_GAMES),
        games: high.games,
        cost: (extra * (high.lost / high.blunders)) / games,
      });
    };

    const { hurried, unhurried } = analysed;
    if (hurried.moves >= NEEDED.rateMoves && unhurried.moves >= NEEDED.rateMoves) {
      compare(hurried, unhurried, {
        id: 'time-trouble', kind: 'time-trouble', title: 'Blunders in time trouble',
        advice: 'Spend a little less time on early moves so there’s some left for the hard ones.',
        puzzles: { set: 'time-trouble' },
      }, 'when short of time', 'with time to think');
    } else if (hurried.moves + unhurried.moves === 0) {
      gaps.push('Time trouble: these games have no clock data.');
    } else {
      gaps.push(`Time trouble: you’ve made ${hurried.moves} moves while short of time in analysed games. We need ${NEEDED.rateMoves} to compare.`);
    }

    const names: Record<Phase, [title: string, where: string, advice: string]> = {
      opening: ['Blunders in the opening', 'in the opening', 'Before each move, check what your opponent’s last move attacks.'],
      middlegame: ['Blunders in the middlegame', 'in the middlegame', 'Before you move, look at every check and capture your opponent would have.'],
      endgame: ['Blunders in the endgame', 'in the endgame', 'Practise simple king-and-pawn and rook endings. They come up all the time.'],
    };
    for (const phase of ['opening', 'middlegame', 'endgame'] as const) {
      const here = analysed.phases[phase];
      const rest = merge((['opening', 'middlegame', 'endgame'] as const).filter((p) => p !== phase).map((p) => analysed.phases[p]));
      const [title, where, advice] = names[phase];
      if (here.moves < NEEDED.rateMoves || rest.moves < NEEDED.rateMoves) {
        if (here.moves < NEEDED.rateMoves) gaps.push(`${title.replace('Blunders in the ', '').replace(/^./, (c) => c.toUpperCase())}: only ${here.moves} analysed moves so far. We need ${NEEDED.rateMoves}.`);
        continue;
      }
      compare(here, rest, { id: `phase-${phase}`, kind: 'phase', title, advice, puzzles: { set: 'phase', phase } }, where, 'in the rest of the game');
    }

    const { winning, slipped } = analysed;
    if (winning.length < NEEDED.winningGames) {
      gaps.push(`Winning positions: you’ve had ${winning.length} in analysed games. We need ${NEEDED.winningGames} to say anything.`);
    } else if (slipped.length >= 2 && slipped.length / winning.length >= 0.25) {
      const points = slipped.reduce((sum, g) => sum + (g.outcome === 'draw' ? 0.5 : 1), 0) / slipped.length;
      found.push({
        id: 'slipped-wins',
        kind: 'slipped-wins',
        title: 'Winning positions that got away',
        evidence: `You were clearly winning in ${winning.length} games and didn’t win ${slipped.length} of them.`,
        sample: `${winning.length} winning positions, from ${games} analysed games`,
        strength: winning.length >= CLEAR_GAMES && slipped.length >= 6 ? 'clear' : 'early',
        advice: 'When you’re ahead, slow down. Trade pieces and ask what your opponent is hoping for.',
        games: slipped,
        cost: (Math.max(0, slipped.length - NORMAL_SLIP * winning.length) * points * 100) / games,
      });
    }
  }

  const weight = (leak: Leak) => leak.cost * (leak.strength === 'clear' ? 1 : 0.6);
  found.sort((a, b) => weight(b) - weight(a));
  return { leaks: found, gaps };
}

export const MAX_LEAKS = 3;
