import { DEFAULT_POSITION } from 'chess.js';
import { fenAfter, lineToSan, numberedLine } from '../analysis/replay';
import type { GameRecord, Puzzle } from '../types';

// Double quotes would end the tag early, and few programs read escaped ones.
const tag = (name: string, value: string) => `[${name} "${value.replace(/["\\]/g, "'")}"]`;

/** One PGN game per puzzle: the position, the best line, and what was played. Opens in any chess program. */
export function puzzleToPgn(puzzle: Puzzle, game?: GameRecord): string {
  const [best, ...others] = puzzle.candidates;
  const line = lineToSan(puzzle.fen, best.eval.pv);
  const comment = `In the game: ${puzzle.playedSan}. Winning chance ${Math.round(puzzle.winAfter)}% instead of ${Math.round(best.win)}%.`;
  const alsoGood = others.filter((c) => best.win - c.win <= 5).map((c) => c.san);
  const note = `{ ${comment}${alsoGood.length ? ` Also good: ${alsoGood.join(', ')}.` : ''} }`;
  const first = numberedLine(puzzle.fen, line.slice(0, 1));
  // PGN repeats the move number after a comment, which numberedLine does from the next position.
  const rest = line.length > 1 ? ` ${numberedLine(fenAfter(puzzle.fen, best.uci), line.slice(1))}` : '';
  const date = game?.playedAt ? new Date(game.playedAt).toISOString().slice(0, 10).replaceAll('-', '.') : '????.??.??';
  return [
    tag('Event', 'Blunder Board puzzle'),
    tag('Site', game?.url ?? '?'),
    tag('Date', date),
    tag('Round', '-'),
    tag('White', game?.white.name ?? '?'),
    tag('Black', game?.black.name ?? '?'),
    tag('Result', '*'),
    ...(puzzle.fen === DEFAULT_POSITION ? [] : [tag('SetUp', '1'), tag('FEN', puzzle.fen)]),
    '',
    `${first} ${note}${rest} *`,
    '',
  ].join('\n');
}

export function puzzlesToPgn(puzzles: Puzzle[], games: Map<string, GameRecord>): string {
  return puzzles.map((p) => puzzleToPgn(p, games.get(p.gameId))).join('\n');
}
