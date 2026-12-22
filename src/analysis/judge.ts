import type { Color, GameRecord, Label, Phase, PositionEval } from '../types';
import { replay } from './replay';
import { winChance } from './winprob';

/** Drops in winning chance, in percentage points. */
export const THRESHOLDS: [Label, number][] = [['blunder', 15], ['mistake', 10], ['inaccuracy', 5]];

export function labelFor(drop: number): Label | undefined {
  return THRESHOLDS.find(([, limit]) => drop >= limit)?.[0];
}

export interface JudgedMove {
  /** Index of the move; the position before it is fens[index]. */
  index: number;
  color: Color;
  phase: Phase;
  /** Winning chances for the side that moved. */
  winBefore: number;
  winAfter: number;
  drop: number;
  label?: Label;
}

export const moverAt = (fen: string): Color => (fen.split(' ')[1] === 'w' ? 'white' : 'black');

export function judgeMove(fen: string, uci: string, index: number, before: PositionEval, after: PositionEval): JudgedMove {
  const color = moverAt(fen);
  const winBefore = winChance(before, color);
  const winAfter = winChance(after, color);
  // The engine's own first choice can look like a small slip from search noise. It isn't one.
  const drop = uci === before.pv[0] ? 0 : Math.max(0, winBefore - winAfter);
  return { index, color, phase: phaseOf(fen, index), winBefore, winAfter, drop, label: labelFor(drop) };
}

/** Judges every move of both sides for which there are evaluations. */
export function judgeGame(game: GameRecord, evals: PositionEval[]): JudgedMove[] {
  const { fens, ucis } = replay(game);
  const count = Math.min(ucis.length, evals.length - 1);
  return Array.from({ length: Math.max(0, count) }, (_, i) => judgeMove(fens[i], ucis[i], i, evals[i], evals[i + 1]));
}

/**
 * A simple, explainable split: an endgame has six or fewer pieces besides kings and pawns;
 * otherwise the first 10 moves are the opening and the rest is the middlegame.
 */
export function phaseOf(fen: string, index: number): Phase {
  const pieces = fen.split(' ', 1)[0].match(/[qrbn]/gi)?.length ?? 0;
  if (pieces <= 6) return 'endgame';
  return index < 20 ? 'opening' : 'middlegame';
}
