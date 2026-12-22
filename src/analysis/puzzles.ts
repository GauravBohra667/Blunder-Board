import { Chess } from 'chess.js';
import type { GameAnalysis, GameRecord, Puzzle, PuzzleCandidate } from '../types';
import { inTimeTrouble } from './clock';
import { judgeGame } from './judge';
import { lineToSan, parseUci, replay } from './replay';
import { newReview } from './srs';
import { winChance } from './winprob';

/** A move counts as right when it is within this many points of the best one. */
export const GOOD_ENOUGH = 5;
/** Below this winning chance the position was already lost, so there's nothing to save. */
const ALREADY_LOST = 20;
/** Above this winning chance after the "blunder", the player was still winning comfortably. */
const STILL_WINNING = 80;
/** A closer look must still show the played move to be this much worse. */
const CLEARLY_WORSE = 10;

export type SkipReason = 'forced' | 'already-lost' | 'still-winning' | 'many-good-moves' | 'not-clear';

export const SKIP_TEXT: Record<SkipReason, string> = {
  forced: 'there was only one legal move',
  'already-lost': 'the position was already lost',
  'still-winning': 'you were still winning comfortably',
  'many-good-moves': 'almost any other move was fine',
  'not-clear': 'a closer look showed the move wasn’t so bad',
};

export interface PuzzleSet {
  puzzles: Puzzle[];
  skipped: SkipReason[];
}

export function buildPuzzles(game: GameRecord, analysis: GameAnalysis, now = Date.now()): PuzzleSet {
  const { fens, ucis } = replay(game);
  const result: PuzzleSet = { puzzles: [], skipped: [] };

  for (const move of judgeGame(game, analysis.evals)) {
    if (move.color !== game.playerColor || move.label !== 'blunder') continue;
    const { index } = move;
    const fen = fens[index];
    const candidates: PuzzleCandidate[] = (analysis.candidates[index] ?? [analysis.evals[index]])
      .filter((e) => e.pv.length > 0)
      .map((e) => ({ uci: e.pv[0], san: lineToSan(fen, e.pv.slice(0, 1))[0], win: winChance(e, move.color), eval: e }))
      .sort((a, b) => b.win - a.win);

    const reason = skipReason(fen, ucis[index], candidates, move.winAfter);
    if (reason) {
      result.skipped.push(reason);
      continue;
    }
    result.puzzles.push({
      id: `${game.id}#${index}`,
      gameId: game.id,
      owner: game.owner,
      ply: index,
      fen,
      color: move.color,
      phase: move.phase,
      timeTrouble: inTimeTrouble(game, index),
      lastUci: ucis[index - 1],
      playedUci: ucis[index],
      playedSan: game.sans[index],
      winBefore: candidates[0].win,
      winAfter: move.winAfter,
      candidates,
      refutation: analysis.evals[index + 1].pv,
      createdAt: now,
      review: newReview(),
    });
  }
  return result;
}

function skipReason(fen: string, played: string, candidates: PuzzleCandidate[], winAfter: number): SkipReason | null {
  const legal = new Chess(fen).moves().length;
  if (legal <= 1 || !candidates.length) return 'forced';
  const best = candidates[0].win;
  if (best < ALREADY_LOST) return 'already-lost';
  if (winAfter > STILL_WINNING) return 'still-winning';
  const playedWin = candidates.find((c) => c.uci === played)?.win ?? winAfter;
  if (best - playedWin < CLEARLY_WORSE) return 'not-clear';
  if (candidates.length >= 5 && candidates.every((c) => best - c.win <= GOOD_ENOUGH)) return 'many-good-moves';
  return null;
}

export interface Hint {
  text: string;
  square?: string;
}

const PIECES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Two hints: first an idea, then which piece to move. */
export function hintsFor(puzzle: Puzzle): [Hint, Hint] {
  const best = puzzle.candidates[0];
  const move = new Chess(puzzle.fen).move(parseUci(best.uci));
  const [reply] = lineToSan(new Chess(move.before).move(parseUci(puzzle.playedUci)).after, puzzle.refutation);

  let idea = reply ? `In the game, your move allowed ${reply}. Look for a move that deals with that idea.` : 'Compare the forcing moves first: checks, captures, then threats.';
  if (best.eval.mate !== undefined && best.win === 100) idea = 'You can force checkmate from here.';
  else if (move.san.includes('+')) idea = 'Start by looking at your checks.';
  else if (move.isCapture()) idea = 'Look closely at what you can capture.';
  else if (move.isKingsideCastle() || move.isQueensideCastle()) idea = 'Think about your king’s safety.';
  else if (move.promotion) idea = 'One of your pawns has big plans.';

  return [{ text: idea }, { text: `Try moving your ${PIECES[move.piece]} on ${move.from}.`, square: move.from }];
}
