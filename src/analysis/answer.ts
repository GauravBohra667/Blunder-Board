import type { Engine } from '../engine/engine';
import type { Puzzle } from '../types';
import { finalEval } from './analyseGame';
import { GOOD_ENOUGH } from './puzzles';
import { fenAfter } from './replay';
import { winChance } from './winprob';

export interface Verdict {
  result: 'best' | 'good' | 'wrong';
  /** The player's winning chance after the move, when known. */
  win?: number;
  /** True when they repeated the move from the game. */
  repeated?: boolean;
}

/** Decides from the saved analysis alone. Returns null when the engine needs to take a look. */
export function quickVerdict(puzzle: Puzzle, uci: string): Verdict | null {
  const [best] = puzzle.candidates;
  if (uci === best.uci) return { result: 'best', win: best.win };
  if (uci === puzzle.playedUci) return { result: 'wrong', win: puzzle.winAfter, repeated: true };
  const known = puzzle.candidates.find((c) => c.uci === uci);
  if (known) return grade(best.win, known.win);
  const final = finalEval(fenAfter(puzzle.fen, uci));
  if (final) return grade(best.win, winChance(final, puzzle.color));
  // The list holds the top moves. If even its last one isn't good enough, nothing outside it is.
  const last = puzzle.candidates.at(-1)!;
  return puzzle.candidates.length > 1 && best.win - last.win > GOOD_ENOUGH ? { result: 'wrong' } : null;
}

const grade = (best: number, win: number): Verdict => ({ result: best - win <= GOOD_ENOUGH ? 'good' : 'wrong', win });

export async function checkAnswer(puzzle: Puzzle, uci: string, engine: Engine, options: { nodes: number; priority?: number }): Promise<Verdict> {
  const quick = quickVerdict(puzzle, uci);
  if (quick) return quick;
  const [evaluation] = await engine.search(fenAfter(puzzle.fen, uci), options);
  return grade(puzzle.candidates[0].win, winChance(evaluation, puzzle.color));
}
