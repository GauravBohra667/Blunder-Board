import type { PositionEval } from '../types';

export interface InfoLine {
  multipv: number;
  /** From White's point of view. */
  eval: PositionEval;
}

/**
 * Reads a UCI "info" line. Engines score from the side to move, so Black's scores are flipped.
 * Lines without a final score (bounds, progress reports) return null.
 */
export function parseInfo(line: string, blackToMove: boolean): InfoLine | null {
  if (!line.startsWith('info ') || / (?:lower|upper)bound /.test(line)) return null;
  const score = / score (cp|mate) (-?\d+)/.exec(line);
  const pv = / pv (.+)$/.exec(line);
  if (!score || !pv) return null;
  const raw = Number(score[2]);
  const value = blackToMove && raw !== 0 ? -raw : raw;
  return {
    multipv: Number(/ multipv (\d+)/.exec(line)?.[1] ?? 1),
    eval: { [score[1]]: value, pv: pv[1].trim().split(/\s+/) },
  };
}
