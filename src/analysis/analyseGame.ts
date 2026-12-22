import { Chess } from 'chess.js';
import type { Engine } from '../engine/engine';
import type { GameAnalysis, GameRecord, PositionEval } from '../types';
import { judgeMove } from './judge';
import { replay } from './replay';

/** Bump this when a change makes old saved analyses wrong. */
export const ANALYSIS_VERSION = 1;
/** Good moves to look for before a blunder, so puzzles can accept more than one answer. */
export const CANDIDATES = 5;
/** Moves kept from each engine line. */
const LINE_LENGTH = 8;

export interface AnalyseOptions {
  nodes: number;
  /** Asked before every search, so a game can move up the queue while it runs. */
  priority?: () => number;
  signal?: AbortSignal;
  onProgress?: (evals: PositionEval[], total: number) => void;
}

/** Positions where the game is over need no engine. */
export function finalEval(fen: string): PositionEval | null {
  const chess = new Chess(fen, { skipValidation: true });
  if (chess.isCheckmate()) return { over: chess.turn() === 'w' ? 'black' : 'white', pv: [] };
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { over: 'draw', pv: [] };
  return null;
}

const trim = (evaluation: PositionEval): PositionEval => ({ ...evaluation, pv: evaluation.pv.slice(0, LINE_LENGTH) });

/** Evaluates every position, then looks more closely at each blunder by the player. */
export async function analyseGame(game: GameRecord, engine: Engine, options: AnalyseOptions): Promise<GameAnalysis> {
  const { nodes, priority, signal, onProgress } = options;
  const { fens, ucis } = replay(game);
  const evals: PositionEval[] = [];
  const candidates: GameAnalysis['candidates'] = {};

  for (const [i, fen] of fens.entries()) {
    signal?.throwIfAborted();
    evals.push(finalEval(fen) ?? trim((await engine.search(fen, { nodes, priority: priority?.(), signal }))[0]));
    onProgress?.([...evals], fens.length);

    if (i === 0) continue;
    const move = judgeMove(fens[i - 1], ucis[i - 1], i - 1, evals[i - 1], evals[i]);
    if (move.label === 'blunder' && move.color === game.playerColor) {
      const found = await engine.search(fens[i - 1], { nodes: nodes * 3, multipv: CANDIDATES, priority: priority?.(), signal });
      candidates[i - 1] = found.map(trim);
    }
  }
  return { key: game.key, version: ANALYSIS_VERSION, nodes, createdAt: Date.now(), evals, candidates };
}
