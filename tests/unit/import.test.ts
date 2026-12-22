import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchChesscomGames, type ChesscomGame } from '../../src/import/chesscom';
import { fetchLichessGames, type LichessGame } from '../../src/import/lichess';
import { openingFamily } from '../../src/import/openings';
import { formatTimeControl, parseTimeControl } from '../../src/import/timeControl';
import type { TimeClass } from '../../src/types';

const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const ALL: TimeClass[] = [];

const lichessGame = (over: Partial<LichessGame> = {}): LichessGame => ({
  id: 'abcd1234', variant: 'standard', speed: 'blitz', status: 'outoftime', createdAt: 1_700_000_000_000, winner: 'white',
  players: { white: { user: { name: 'Ann', id: 'ann' }, rating: 1500 }, black: { user: { name: 'Bob', id: 'bob' }, rating: 1490 } },
  moves: 'e4 c5 Nf3 d6', clocks: [18003, 18003, 17667, 17500], clock: { initial: 180, increment: 0 }, ...over,
});

const chesscomGame = (n: number, over: Partial<ChesscomGame> = {}): ChesscomGame => ({
  url: `https://www.chess.com/game/live/${n}`, uuid: `u${n}`, rules: 'chess', time_class: 'blitz', end_time: 1_700_000_000 + n,
  white: { username: 'Ann', rating: 1000, result: 'win' }, black: { username: 'Bob', rating: 1001, result: 'timeout' },
  pgn: `[White "Ann"]\n[Black "Bob"]\n[Result "1-0"]\n[TimeControl "180+2"]\n\n1. e4 {[%clk 0:03:01]} 1... e5 {[%clk 0:03:00.5]} 1-0`, ...over,
});

afterEach(() => void vi.useRealTimers());

describe('Lichess import', () => {
  it('reads streamed games, clocks and colour, and never asks for variants', async () => {
    const fetchFn = vi.fn(async () => new Response(`${JSON.stringify(lichessGame())}\n${JSON.stringify(lichessGame({ id: 'x', variant: 'chess960' }))}\n`));
    const games = await fetchLichessGames('BOB', { max: 5, timeClasses: ALL, fetchFn });
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ playerColor: 'black', outcome: 'loss', termination: 'time', timeClass: 'blitz', owner: 'lichess:bob' });
    expect(games[0].clocks).toEqual([180.03, 180.03, 176.67, 175]);
    expect(games[0].opening.name).toMatch(/^Sicilian Defense/);
    const url = new URL((fetchFn.mock.calls as unknown as [string][])[0][0]);
    expect(url.searchParams.get('perfType')).not.toContain('chess960');
    expect(url.searchParams.get('max')).toBe('5');
  });

  it('reports an unknown user only after checking the account', async () => {
    const fetchFn = vi.fn(async () => json({ error: 'Not found' }, 404));
    await expect(fetchLichessGames('nobody', { max: 5, timeClasses: ALL, fetchFn })).rejects.toMatchObject({ code: 'not-found' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('recovers from a stray 404 for a real player', async () => {
    vi.useFakeTimers();
    const replies = [json({}, 404), json({ id: 'ann' }), new Response(JSON.stringify(lichessGame()))];
    const promise = fetchLichessGames('ann', { max: 5, timeClasses: ALL, fetchFn: async () => replies.shift()! });
    await vi.runAllTimersAsync();
    expect(await promise).toHaveLength(1);
  });

  it('passes on the waiting time when rate limited, without hammering the site', async () => {
    const fetchFn = vi.fn(async () => new Response('', { status: 429 }));
    await expect(fetchLichessGames('ann', { max: 5, timeClasses: ALL, fetchFn })).rejects.toMatchObject({ code: 'rate-limited', retryAfter: 60 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('explains connection problems', async () => {
    const fetchFn = async () => { throw new TypeError('Failed to fetch'); };
    await expect(fetchLichessGames('ann', { max: 5, timeClasses: ALL, fetchFn })).rejects.toMatchObject({ code: 'offline' });
  });
});

describe('Chess.com import', () => {
  const archives = { archives: ['https://api.chess.com/pub/player/ann/games/2024/01', 'https://api.chess.com/pub/player/ann/games/2024/02'] };

  it('reads months one at a time, newest first, and stops when it has enough', async () => {
    let active = 0;
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      expect(++active).toBe(1);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      urls.push(url);
      if (url.endsWith('archives')) return json(archives);
      return json({ games: [chesscomGame(1), chesscomGame(2), chesscomGame(3, { rules: 'chess960' })] });
    }) as typeof fetch;
    const games = await fetchChesscomGames('Ann', { max: 3, timeClasses: ALL, fetchFn });
    expect(games.map((g) => g.key)).toEqual(['chesscom-u2', 'chesscom-u1', 'chesscom-u2']);
    expect(urls.map((u) => u.slice(-7))).toEqual(['rchives', '2024/02', '2024/01']);
    expect(games[0]).toMatchObject({ termination: 'time', outcome: 'win', initial: 180, increment: 2, clocks: [181, 180.5] });
  });

  it('filters by time control', async () => {
    const fetchFn = (async (url: string) =>
      url.endsWith('archives') ? json({ archives: archives.archives.slice(0, 1) }) : json({ games: [chesscomGame(1), chesscomGame(2, { time_class: 'rapid' })] })) as typeof fetch;
    const games = await fetchChesscomGames('ann', { max: 9, timeClasses: ['rapid'], fetchFn });
    expect(games.map((g) => g.key)).toEqual(['chesscom-u2']);
  });

  it('waits and retries when rate limited', async () => {
    vi.useFakeTimers();
    const replies = [new Response('', { status: 429 }), json({ archives: [] })];
    const notes: (string | undefined)[] = [];
    const promise = fetchChesscomGames('ann', { max: 5, timeClasses: ALL, fetchFn: async () => replies.shift()!, onProgress: (_, note) => notes.push(note) });
    await vi.runAllTimersAsync();
    expect(await promise).toEqual([]);
    expect(notes[0]).toMatch(/slow down/);
  });

  it('reports an unknown user', async () => {
    await expect(fetchChesscomGames('nobody', { max: 5, timeClasses: ALL, fetchFn: async () => json({}, 404) })).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('time controls and openings', () => {
  it('classifies common time controls', () => {
    expect(parseTimeControl('60')).toMatchObject({ timeClass: 'bullet', initial: 60, increment: 0 });
    expect(parseTimeControl('180+2').timeClass).toBe('blitz');
    expect(parseTimeControl('600').timeClass).toBe('rapid');
    expect(parseTimeControl('1800+20').timeClass).toBe('classical');
    expect(parseTimeControl('40/7200:3600').timeClass).toBe('classical');
    expect(parseTimeControl('1/86400')).toEqual({ timeClass: 'daily' });
    expect(parseTimeControl('-').timeClass).toBe('unknown');
  });

  it('formats them for people', () => {
    expect(formatTimeControl(parseTimeControl('180+2'))).toBe('3+2');
    expect(formatTimeControl(parseTimeControl('30'))).toBe('30s+0');
    expect(formatTimeControl(parseTimeControl('90+1'))).toBe('1.5+1');
  });

  it('groups opening variations', () => {
    expect(openingFamily('Sicilian Defense: Najdorf Variation, English Attack')).toBe('Sicilian Defense');
  });
});
