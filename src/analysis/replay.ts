import { Chess } from 'chess.js';
import type { GameRecord } from '../types';

export interface Replay {
  /** Positions: index 0 is the start, index n is after half-move n. */
  fens: string[];
  /** Moves in UCI notation; ucis[n] leads from fens[n] to fens[n + 1]. */
  ucis: string[];
}

const cache = new WeakMap<object, Replay>();

export function replay(game: Pick<GameRecord, 'sans' | 'startFen'>): Replay {
  const cached = cache.get(game);
  if (cached) return cached;
  const chess = new Chess(game.startFen);
  const result: Replay = { fens: [chess.fen()], ucis: [] };
  for (const san of game.sans) {
    const move = chess.move(san);
    result.fens.push(move.after);
    result.ucis.push(move.lan);
  }
  cache.set(game, result);
  return result;
}

/** Turns an engine line into readable moves, stopping at anything that doesn't fit the position. */
export function lineToSan(fen: string, line: string[]): string[] {
  const chess = new Chess(fen, { skipValidation: true });
  const sans: string[] = [];
  for (const uci of line) {
    try {
      sans.push(chess.move(parseUci(uci)).san);
    } catch {
      break;
    }
  }
  return sans;
}

/** "1. e4 e5 2. Nf3" with PGN numbering from any position. */
export function numberedLine(fen: string, sans: string[]): string {
  const fields = fen.split(' ');
  let number = Number(fields[5] ?? 1);
  let white = fields[1] === 'w';
  return sans
    .map((san, i) => {
      const text = white ? `${number}. ${san}` : i === 0 ? `${number}... ${san}` : san;
      if (!white) number++;
      white = !white;
      return text;
    })
    .join(' ');
}

export const parseUci = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export function fenAfter(fen: string, uci: string): string {
  const chess = new Chess(fen, { skipValidation: true });
  return chess.move(parseUci(uci)).after;
}
