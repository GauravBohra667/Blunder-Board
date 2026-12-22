// Lichess API: https://lichess.org/api#tag/Games/operation/apiGamesUser
// Games stream back as one JSON object per line. Lichess asks for one request at a time.
import { Chess } from 'chess.js';
import type { Color, GameRecord, Termination, TimeClass } from '../types';
import { ImportError } from './errors';
import { request, sleep, type HttpOptions } from './http';
import { findOpening } from './openings';
import { outcomeFor } from './pgn';

const SITE = 'Lichess';

const PERFS: Record<Exclude<TimeClass, 'unknown'>, string[]> = {
  bullet: ['ultraBullet', 'bullet'],
  blitz: ['blitz'],
  rapid: ['rapid'],
  classical: ['classical'],
  daily: ['correspondence'],
};

interface LichessPlayer {
  user?: { name: string; id: string };
  aiLevel?: number;
  rating?: number;
}

export interface LichessGame {
  id: string;
  variant: string;
  speed: string;
  status: string;
  createdAt: number;
  winner?: Color;
  players: { white: LichessPlayer; black: LichessPlayer };
  opening?: { eco: string; name: string };
  moves: string;
  clocks?: number[];
  clock?: { initial: number; increment: number };
}

export interface FetchGamesOptions extends HttpOptions {
  max: number;
  timeClasses: TimeClass[];
  /** `found` is null when only the note changed. */
  onProgress?: (found: number | null, note?: string) => void;
}

export async function fetchLichessGames(username: string, options: FetchGamesOptions): Promise<GameRecord[]> {
  const perfs = options.timeClasses.flatMap((t) => (t === 'unknown' ? [] : PERFS[t]));
  const params = new URLSearchParams({
    max: String(options.max),
    // Always sent: it also keeps Chess960 and other variants out.
    perfType: (perfs.length ? perfs : Object.values(PERFS).flat()).join(','),
    clocks: 'true',
    opening: 'true',
  });
  const user = encodeURIComponent(username);
  const url = `https://lichess.org/api/games/user/${user}?${params}`;
  const http = { ...options, headers: { Accept: 'application/x-ndjson' } };

  let response = await request(url, SITE, http);
  if (response.status === 404) {
    // Lichess occasionally returns a stray 404 for real players, so check the account first.
    const account = await request(`https://lichess.org/api/user/${user}`, SITE, options);
    if (account.status === 404) throw notFound(username);
    const profile = (await account.json()) as { disabled?: boolean };
    if (profile.disabled) throw new ImportError('not-found', `The Lichess account “${username}” has been closed.`);
    await sleep(1000, options.signal);
    response = await request(url, SITE, http);
  }
  if (!response.ok) throw new ImportError('server', `Lichess couldn't send the games (error ${response.status}). Try again shortly.`);

  const records: GameRecord[] = [];
  for await (const line of readLines(response, options.signal)) {
    const record = await fromLichess(JSON.parse(line) as LichessGame, username);
    if (record) records.push(record);
    options.onProgress?.(records.length);
  }
  return records;
}

function notFound(username: string) {
  return new ImportError('not-found', `We couldn't find “${username}” on Lichess. Check the spelling, or try Chess.com.`);
}

async function* readLines(response: Response, signal?: AbortSignal): AsyncGenerator<string> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += value ?? '';
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop()!;
      for (const line of lines) if (line.trim()) yield line;
      if (done) return;
    }
  } catch (cause) {
    if (signal?.aborted) throw new ImportError('cancelled', 'Import cancelled.');
    if (cause instanceof ImportError) throw cause;
    throw new ImportError('offline', 'The connection to Lichess dropped part-way. Try again.');
  }
}

export async function fromLichess(game: LichessGame, username: string): Promise<GameRecord | null> {
  if (game.variant !== 'standard' || !game.moves) return null;
  const { white, black } = game.players;
  const id = username.toLowerCase();
  const playerColor: Color | null = white.user?.id === id ? 'white' : black.user?.id === id ? 'black' : null;
  if (!playerColor) return null;

  const chess = new Chess();
  try {
    for (const san of game.moves.split(' ')) chess.move(san);
  } catch {
    return null;
  }
  const moves = chess.history({ verbose: true });
  if (moves.length < 2) return null;

  const owner = `lichess:${id}`;
  const key = `lichess-${game.id}`;
  const daily = game.speed === 'correspondence';
  const decided = game.winner ? (game.winner === 'white' ? '1-0' : '0-1') : '1/2-1/2';
  return {
    id: `${owner}|${key}`,
    key,
    owner,
    source: 'lichess',
    url: `https://lichess.org/${game.id}/${playerColor}`,
    white: playerOf(white),
    black: playerOf(black),
    playerColor,
    outcome: ['aborted', 'noStart', 'unknownFinish'].includes(game.status) ? 'unknown' : outcomeFor(decided, playerColor),
    termination: TERMINATIONS[game.status] ?? 'other',
    opening: await findOpening(moves, game.opening?.name),
    timeClass: daily ? 'daily' : game.speed === 'ultraBullet' ? 'bullet' : (game.speed as TimeClass),
    initial: game.clock?.initial,
    increment: game.clock?.increment,
    playedAt: game.createdAt,
    sans: moves.map((m) => m.san),
    clocks: daily || !game.clocks ? undefined : moves.map((_, i) => (game.clocks![i] ?? null) === null ? null : game.clocks![i] / 100),
  };
}

const TERMINATIONS: Record<string, Termination> = {
  mate: 'checkmate',
  resign: 'resignation',
  outoftime: 'time',
  timeout: 'abandoned',
  draw: 'draw',
  stalemate: 'draw',
};

function playerOf(p: LichessPlayer) {
  return { name: p.user?.name ?? (p.aiLevel ? `Stockfish level ${p.aiLevel}` : 'Anonymous'), rating: p.rating };
}
