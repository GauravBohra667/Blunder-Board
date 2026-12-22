// Chess.com Published-Data API: https://www.chess.com/news/view/published-data-api
// Games come in monthly archives. Chess.com blocks parallel requests, so months are read one by one.
import type { Color, GameRecord, Termination, TimeClass } from '../types';
import { ImportError } from './errors';
import { request, sleep, type HttpOptions } from './http';
import type { FetchGamesOptions } from './lichess';
import { parsePgn, toGameRecord } from './pgn';

const SITE = 'Chess.com';
const API = 'https://api.chess.com/pub/player';
/** Stop looking after this many months, so a rarely used account doesn't cause dozens of requests. */
const MAX_MONTHS = 24;
const MAX_RATE_LIMIT_RETRIES = 2;

interface ChesscomSide {
  username: string;
  rating: number;
  result: string;
}

export interface ChesscomGame {
  url: string;
  uuid?: string;
  pgn?: string;
  rules: string;
  time_class: string;
  end_time: number;
  white: ChesscomSide;
  black: ChesscomSide;
}

export async function fetchChesscomGames(username: string, options: FetchGamesOptions): Promise<GameRecord[]> {
  const user = encodeURIComponent(username.toLowerCase());
  const list = await politeRequest(`${API}/${user}/games/archives`, options);
  if (list.status === 404 || list.status === 410) {
    throw new ImportError('not-found', `We couldn't find “${username}” on Chess.com. Check the spelling, or try Lichess.`);
  }
  if (!list.ok) throw serverError(list.status);

  const { archives } = (await list.json()) as { archives: string[] };
  const records: GameRecord[] = [];
  for (const archive of archives.slice(-MAX_MONTHS).reverse()) {
    const month = archive.split('/').slice(-2).reverse().join('/');
    options.onProgress?.(records.length, `Reading ${month}`);
    const response = await politeRequest(archive, options);
    if (response.status === 404) continue;
    if (!response.ok) throw serverError(response.status);

    const { games } = (await response.json()) as { games: ChesscomGame[] };
    for (const game of games.reverse()) {
      if (options.timeClasses.length && !options.timeClasses.includes(game.time_class as TimeClass)) continue;
      const record = await fromChesscom(game, username);
      if (record) records.push(record);
      if (records.length >= options.max) return records;
      if (records.length % 10 === 0) await new Promise((r) => setTimeout(r));
    }
  }
  return records;
}

/** Waits and retries a couple of times when Chess.com says "too many requests". */
async function politeRequest(url: string, options: FetchGamesOptions & HttpOptions): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request(url, SITE, { signal: options.signal, fetchFn: options.fetchFn });
    } catch (error) {
      const limited = error instanceof ImportError && error.code === 'rate-limited';
      if (!limited || attempt >= MAX_RATE_LIMIT_RETRIES) throw error;
      const seconds = Math.min(error.retryAfter ?? 60, 10 * (attempt + 1));
      options.onProgress?.(null, `Chess.com asked us to slow down. Waiting ${seconds} seconds`);
      await sleep(seconds * 1000, options.signal);
    }
  }
}

const serverError = (status: number) =>
  new ImportError('server', `Chess.com couldn't send the games (error ${status}). Try again shortly.`);

export async function fromChesscom(game: ChesscomGame, username: string): Promise<GameRecord | null> {
  if (game.rules !== 'chess' || !game.pgn) return null;
  const name = username.toLowerCase();
  const playerColor: Color | null =
    game.white.username.toLowerCase() === name ? 'white' : game.black.username.toLowerCase() === name ? 'black' : null;
  if (!playerColor) return null;

  try {
    const parsed = parsePgn(game.pgn);
    if (parsed.moves.length < 2) return null;
    return await toGameRecord(parsed, {
      key: `chesscom-${game.uuid ?? game.url.split('/').pop()}`,
      owner: `chesscom:${name}`,
      source: 'chesscom',
      url: game.url,
      playerColor,
      white: { name: game.white.username, rating: game.white.rating },
      black: { name: game.black.username, rating: game.black.rating },
      timeClass: game.time_class as TimeClass,
      termination: terminationOf(game),
      playedAt: game.end_time * 1000,
    });
  } catch {
    return null;
  }
}

function terminationOf(game: ChesscomGame): Termination {
  const codes = [game.white.result, game.black.result];
  if (codes.includes('checkmated')) return 'checkmate';
  if (codes.includes('resigned')) return 'resignation';
  if (codes.includes('timeout')) return 'time';
  if (codes.includes('abandoned')) return 'abandoned';
  return codes.includes('win') ? 'other' : 'draw';
}
