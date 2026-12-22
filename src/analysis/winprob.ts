import type { Color, PositionEval } from '../types';

// Lichess's published curve, fitted to real games: https://lichess.org/page/accuracy
const MULTIPLIER = -0.00368208;

/** White's winning chance (0-100) for a centipawn score. */
export function winFromCp(cp: number): number {
  const capped = Math.max(-1000, Math.min(1000, cp));
  return 100 / (1 + Math.exp(MULTIPLIER * capped));
}

/** Winning chance (0-100) from one side's point of view. A forced mate counts as certain. */
export function winChance(evaluation: PositionEval, side: Color = 'white'): number {
  let white = 50;
  if (evaluation.over) white = evaluation.over === 'draw' ? 50 : evaluation.over === 'white' ? 100 : 0;
  else if (evaluation.mate !== undefined) white = evaluation.mate > 0 ? 100 : 0;
  else if (evaluation.cp !== undefined) white = winFromCp(evaluation.cp);
  return side === 'white' ? white : 100 - white;
}

/** "+1.3", "-0.4", "#5" (White mates in 5), "#-2" (Black mates in 2) or a final result. */
export function formatEval(evaluation: PositionEval): string {
  if (evaluation.over) return evaluation.over === 'draw' ? '½–½' : evaluation.over === 'white' ? '1–0' : '0–1';
  if (evaluation.mate !== undefined) return `#${evaluation.mate}`;
  const pawns = (evaluation.cp ?? 0) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/** The same in words, for people who don't read engine scores. */
export function describeEval(evaluation: PositionEval): string {
  if (evaluation.over) return evaluation.over === 'draw' ? 'The game is drawn' : `${side(evaluation.over)} has won`;
  if (evaluation.mate !== undefined) {
    return `${side(evaluation.mate > 0 ? 'white' : 'black')} can force checkmate in ${Math.abs(evaluation.mate)}`;
  }
  const cp = evaluation.cp ?? 0;
  const leader = side(cp > 0 ? 'white' : 'black');
  const size = Math.abs(cp);
  if (size < 50) return 'About even';
  if (size < 150) return `${leader} is slightly better`;
  if (size < 350) return `${leader} is clearly better`;
  return `${leader} is winning`;
}

const side = (color: Color) => (color === 'white' ? 'White' : 'Black');
