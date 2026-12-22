import { beforeEach, describe, expect, it } from 'vitest';
import { blunderTrend, recentDays, streak } from '../../src/analysis/progress';
import { newReview } from '../../src/analysis/srs';
import { isOutdated } from '../../src/import/demo';
import { readPgnFile } from '../../src/import/pgn';
import { exportBackup, importBackup, parseBackup } from '../../src/storage/backup';
import { addPuzzles, deleteLibrary, destroyDb, getActivity, getAnalysis, getGames, getPuzzles, recordActivity, saveAnalysis, saveGames, savePuzzle } from '../../src/storage/db';
import { puzzleToPgn } from '../../src/storage/puzzlePgn';
import type { GameAnalysis, GameRecord, Library, Puzzle } from '../../src/types';

const library = (id: string): Library => ({ id, source: 'pgn', name: id, updatedAt: 1 });
const game = (owner: string, key: string, playedAt = 1): GameRecord => ({
  id: `${owner}|${key}`, key, owner, source: 'pgn', white: { name: 'A "Ace" B' }, black: { name: 'C' }, playerColor: 'white', outcome: 'win',
  termination: 'other', opening: { name: 'X' }, timeClass: 'blitz', playedAt, sans: ['e4', 'e5'],
});
const analysis = (key: string): GameAnalysis => ({ key, version: 1, nodes: 1, createdAt: 1, evals: [{ cp: 0, pv: ['e2e4'] }, { cp: -400, pv: ['e7e5'] }], candidates: {} });
const puzzle = (owner: string, key: string, over: Partial<Puzzle> = {}): Puzzle => ({
  id: `${owner}|${key}#1`, gameId: `${owner}|${key}`, owner, ply: 1, color: 'black', phase: 'opening', playedUci: 'f7f6', playedSan: 'f6', winBefore: 50, winAfter: 20,
  fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', refutation: ['d2d4'], createdAt: 1, review: newReview(),
  candidates: [{ uci: 'e7e5', san: 'e5', win: 50, eval: { cp: 0, pv: ['e7e5', 'g1f3', 'b8c6'] } }, { uci: 'c7c5', san: 'c5', win: 48, eval: { cp: 20, pv: ['c7c5'] } }], ...over,
});

beforeEach(destroyDb);

describe('saved games', () => {
  it('lists newest first and keeps players apart', async () => {
    await saveGames(library('me'), [game('me', 'a', 1), game('me', 'b', 5)]);
    await saveGames(library('you'), [game('you', 'a')]);
    expect((await getGames('me')).map((g) => g.key)).toEqual(['b', 'a']);
  });

  it('keeps an analysis that another player’s copy of the game still uses', async () => {
    await saveGames(library('me'), [game('me', 'a'), game('me', 'b')]);
    await saveGames(library('you'), [game('you', 'a')]);
    await saveAnalysis(analysis('a'));
    await saveAnalysis(analysis('b'));
    await deleteLibrary('me');
    expect(await getAnalysis('a')).toBeDefined();
    expect(await getAnalysis('b')).toBeUndefined();
  });

  it('never overwrites practice history when puzzles are made again', async () => {
    await addPuzzles([puzzle('me', 'a')]);
    await savePuzzle(puzzle('me', 'a', { review: { ...newReview(), attempts: 3 } }));
    expect(await addPuzzles([puzzle('me', 'a'), puzzle('me', 'b')])).toBe(1);
    expect((await getPuzzles('me')).find((p) => p.gameId === 'me|a')?.review.attempts).toBe(3);
  });
});

describe('demo', () => {
  it('notices when the saved demo was built from other games', () => {
    const now = [game('demo', 'demo-1'), game('demo', 'demo-2')];
    expect(isOutdated([], now)).toBe(false);
    expect(isOutdated(now, now)).toBe(false);
    expect(isOutdated([{ ...now[0], sans: ['d4', 'd5'] }, now[1]], now)).toBe(true);
    expect(isOutdated([...now, game('demo', 'demo-3')], now)).toBe(true);
  });
});

describe('backup', () => {
  const fill = async () => {
    await saveGames(library('me'), [game('me', 'a')]);
    await saveAnalysis(analysis('a'));
    await addPuzzles([puzzle('me', 'a')]);
    await recordActivity('2026-01-01', true);
  };

  it('survives a round trip', async () => {
    await fill();
    const before = await exportBackup();
    await destroyDb();
    await importBackup(parseBackup(JSON.stringify(before)));
    expect({ ...(await exportBackup()), exportedAt: '' }).toEqual({ ...before, exportedAt: '' });
  });

  it('keeps whichever copy of a puzzle was practised last', async () => {
    await fill();
    const old = await exportBackup();
    await savePuzzle(puzzle('me', 'a', { review: { ...newReview(), attempts: 2, lastAt: 99 } }));
    await importBackup(old);
    expect((await getPuzzles('me'))[0].review.attempts).toBe(2);
  });

  it('refuses other files, newer versions and damaged data', async () => {
    await fill();
    const good = await exportBackup();
    expect(() => parseBackup('nope')).toThrow(/isn’t a Blunder Board backup/);
    expect(() => parseBackup('{"a":1}')).toThrow(/isn’t a Blunder Board backup/);
    expect(() => parseBackup(JSON.stringify({ ...good, version: 99 }))).toThrow(/newer version/);
    expect(() => parseBackup(JSON.stringify({ ...good, puzzles: [{ id: 'x' }] }))).toThrow(/damaged/);
    expect(() => parseBackup(JSON.stringify({ ...good, games: [{ ...good.games[0], url: 'javascript:alert(1)' }] }))).toThrow(/damaged/);
  });
});

describe('puzzle export', () => {
  it('writes PGN that reads back, with the solution first', async () => {
    const pgn = puzzleToPgn(puzzle('me', 'a'), game('me', 'a', Date.UTC(2026, 0, 2)));
    expect(pgn).toContain('1... e5 {');
    expect(pgn).toContain('Also good: c5.');
    const { games } = await readPgnFile(pgn);
    expect(games[0].moves.map((m) => m.san)).toEqual(['e5', 'Nf3', 'Nc6']);
    expect(games[0].headers.Date).toBe('2026.01.02');
  });

  it('numbers lines that start with White', async () => {
    const white = puzzle('me', 'a', { color: 'white', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', candidates: [{ uci: 'g1f3', san: 'Nf3', win: 50, eval: { cp: 0, pv: ['g1f3', 'b8c6', 'f1b5'] } }] });
    const pgn = puzzleToPgn(white);
    expect(pgn).toMatch(/2\. Nf3 \{.*\} 2\.\.\. Nc6 3\. Bb5 \*/);
    expect((await readPgnFile(pgn)).games[0].moves).toHaveLength(3);
  });
});

describe('progress', () => {
  const now = new Date(2026, 2, 10, 9).getTime();
  const day = (d: string, solved = 1) => ({ day: d, solved, missed: 0 });

  it('counts consecutive days, giving today a chance', () => {
    expect(streak([day('2026-03-10'), day('2026-03-09'), day('2026-03-07')], now)).toEqual({ days: 2, doneToday: true });
    expect(streak([day('2026-03-09'), day('2026-03-08')], now)).toEqual({ days: 2, doneToday: false });
    expect(streak([day('2026-03-08')], now)).toEqual({ days: 0, doneToday: false });
    expect(streak([], now).days).toBe(0);
  });

  it('records practice and fills in quiet days', async () => {
    await recordActivity('2026-03-10', true);
    await recordActivity('2026-03-10', false);
    const days = recentDays(await getActivity(), now, 3);
    expect(days).toEqual([{ day: '2026-03-08', solved: 0, missed: 0 }, { day: '2026-03-09', solved: 0, missed: 0 }, { day: '2026-03-10', solved: 1, missed: 1 }]);
  });

  it('shows blunders per game, oldest first', () => {
    const games = [game('me', 'b', 9), game('me', 'a', 3), { ...game('me', 'c'), playedAt: null }];
    const analyses = new Map(['a', 'b', 'c'].map((k) => [k, analysis(k)]));
    expect(blunderTrend(games, analyses).map((t) => [t.game.key, t.blunders])).toEqual([['a', 0], ['b', 0]]);
  });
});
