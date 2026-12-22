import { Chess, DEFAULT_POSITION, type Move } from 'chess.js';
import type { Color, GameRecord, Outcome, Termination } from '../types';
import { ImportError } from './errors';
import { findOpening } from './openings';
import { parseTimeControl } from './timeControl';

export const MAX_PGN_GAMES = 500;

export interface ParsedPgn {
  headers: Record<string, string>;
  moves: Move[];
  clocks?: (number | null)[];
}

/** Splits a file into single games. Tags inside {comments} are ignored. */
export function splitPgn(text: string): string[] {
  const games: string[] = [];
  let current: string[] = [];
  let sawMoves = false;
  let inComment = false;

  const flush = () => {
    const game = current.join('\n').trim();
    if (game) games.push(game);
    current = [];
    sawMoves = false;
  };

  for (const line of text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    if (!inComment && line.startsWith('%')) continue;
    const isTag = !inComment && /^\s*\[\s*[A-Za-z0-9_]+\s+"/.test(line);
    if (isTag && sawMoves) flush();
    if (!isTag && line.trim()) sawMoves = true;
    if (!isTag) {
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (inComment) inComment = char !== '}';
        else if (char === '{') inComment = true;
        else if (char === ';') break;
      }
    }
    current.push(line);
  }
  flush();
  return games;
}

/** Parses "[%clk 1:02:03.4]" into seconds. */
export function parseClock(comment: string): number | null {
  const match = /\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\]/.exec(comment);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** Parses one game. Throws when the PGN is malformed or contains an illegal move. */
export function parsePgn(pgn: string): ParsedPgn {
  const chess = new Chess();
  // chess.js can't read escaped quotes inside a tag, such as [White "Ann \"Ace\" Lee"].
  chess.loadPgn(pgn.replace(/^\s*\[.*\\".*\]\s*$/gm, (line) => line.replaceAll('\\"', "'")));
  const moves = chess.history({ verbose: true });
  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]));
  const clocks = moves.map((m) => parseClock(comments.get(m.after) ?? ''));
  return {
    headers: chess.getHeaders(),
    moves,
    clocks: clocks.some((c) => c !== null) ? clocks : undefined,
  };
}

export function outcomeFor(result: string | undefined, color: Color): Outcome {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return color === 'white' ? 'win' : 'loss';
  if (result === '0-1') return color === 'black' ? 'win' : 'loss';
  return 'unknown';
}

function terminationFrom(headers: Record<string, string>, moves: Move[]): Termination {
  if (moves.at(-1)?.san.endsWith('#')) return 'checkmate';
  const text = (headers.Termination ?? '').toLowerCase();
  if (/time/.test(text)) return 'time';
  if (/abandon/.test(text)) return 'abandoned';
  if (/resign/.test(text)) return 'resignation';
  if (headers.Result === '1/2-1/2') return 'draw';
  return 'other';
}

/** Dates in PGNs are often incomplete ("2024.??.??"); those are treated as unknown. */
export function parseDate(headers: Record<string, string>): number | null {
  const date = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(headers.UTCDate ?? headers.Date ?? '');
  if (!date) return null;
  const time = /^(\d{2}):(\d{2}):(\d{2})$/.exec(headers.UTCTime ?? '') ?? [0, 0, 0, 0];
  const ms = Date.UTC(+date[1], +date[2] - 1, +date[3], +time[1], +time[2], +time[3]);
  return Number.isNaN(ms) ? null : ms;
}

const rating = (text: string | undefined) => (Number(text) > 0 ? Number(text) : undefined);

/** Small, stable text hash (cyrb53) used to give pasted games an id. */
export function hashText(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export function isStandard(headers: Record<string, string>): boolean {
  const variant = (headers.Variant ?? 'standard').toLowerCase();
  return ['standard', 'chess', 'from position'].includes(variant);
}

/** Turns a parsed PGN into the app's own game record. */
export async function toGameRecord(
  parsed: ParsedPgn,
  meta: Pick<GameRecord, 'owner' | 'source' | 'playerColor'> & Partial<GameRecord>,
): Promise<GameRecord> {
  const { headers, moves, clocks } = parsed;
  const tc = parseTimeControl(headers.TimeControl);
  const sans = moves.map((m) => m.san);
  const key = meta.key ?? `pgn-${hashText([headers.White, headers.Black, headers.Date, headers.UTCTime, headers.Round, ...sans].join('|'))}`;
  const startFen = moves[0]?.before;
  return {
    white: { name: headers.White || 'White', rating: rating(headers.WhiteElo) },
    black: { name: headers.Black || 'Black', rating: rating(headers.BlackElo) },
    outcome: outcomeFor(headers.Result, meta.playerColor),
    termination: terminationFrom(headers, moves),
    opening: await findOpening(moves, headers.Opening),
    timeClass: tc.timeClass,
    initial: tc.initial,
    increment: tc.increment,
    playedAt: parseDate(headers),
    startFen: startFen && startFen !== DEFAULT_POSITION ? startFen : undefined,
    sans,
    // Daily clocks count time per move, which says nothing about time trouble.
    clocks: tc.timeClass === 'daily' ? undefined : clocks,
    ...meta,
    key,
    id: `${meta.owner}|${key}`,
  };
}

export interface PgnFile {
  games: ParsedPgn[];
  /** Every name in the file with how many games it appears in, most frequent first. */
  names: { name: string; count: number }[];
  /** Games that couldn't be read, are variants, or have no moves. */
  skipped: number;
  /** Games beyond the size limit that weren't read. */
  dropped: number;
}

/** Reads a whole PGN file, giving the page a chance to breathe between games. */
export async function readPgnFile(
  text: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<PgnFile> {
  const all = splitPgn(text);
  if (!all.length) throw new ImportError('bad-pgn', "There's no PGN here yet. Paste a game or choose a .pgn file.");
  const chunks = all.slice(0, MAX_PGN_GAMES);
  const games: ParsedPgn[] = [];
  const counts = new Map<string, number>();
  let skipped = 0;

  for (const [i, chunk] of chunks.entries()) {
    if (signal?.aborted) throw new ImportError('cancelled', 'Import cancelled.');
    try {
      const game = parsePgn(chunk);
      if (!isStandard(game.headers) || game.moves.length < 2) throw new Error('unsupported');
      games.push(game);
      for (const name of new Set([game.headers.White, game.headers.Black])) {
        if (name && name !== '?') counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    } catch {
      skipped++;
    }
    if (i % 10 === 9) {
      onProgress?.(i + 1, chunks.length);
      await new Promise((r) => setTimeout(r));
    }
  }

  if (!games.length) {
    throw new ImportError('bad-pgn', "We couldn't read any standard chess games in that PGN. Check that it was copied in full.");
  }
  const names = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return { games, names, skipped, dropped: all.length - chunks.length };
}

/** Builds records for the chosen player. Games they didn't play in are left out. */
export async function recordsForPlayer(file: PgnFile, player: string): Promise<GameRecord[]> {
  const same = (name: string | undefined) => (name ?? '').toLowerCase() === player.toLowerCase();
  const records: GameRecord[] = [];
  for (const game of file.games) {
    const playerColor = same(game.headers.White) ? 'white' : same(game.headers.Black) ? 'black' : null;
    if (!playerColor) continue;
    records.push(await toGameRecord(game, { owner: `pgn:${player.toLowerCase()}`, source: 'pgn', playerColor }));
  }
  return records;
}
