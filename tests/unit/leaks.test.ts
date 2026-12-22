import { describe, expect, it } from 'vitest';
import { findLeaks } from '../../src/analysis/leaks';
import { analysedStats, importStats, resultsOf } from '../../src/analysis/stats';
import type { Color, GameAnalysis, GameRecord, Outcome, PositionEval } from '../../src/types';

let n = 0;
function game(outcome: Outcome, over: Partial<GameRecord> = {}): GameRecord {
  const key = `g${n++}`;
  return {
    id: `me|${key}`, key, owner: 'me', source: 'pgn', white: { name: 'Me' }, black: { name: 'You' }, playerColor: 'white',
    outcome, termination: 'other', opening: { name: 'Italian Game: Main Line' }, timeClass: 'blitz', playedAt: null, sans: [], ...over,
  };
}
const many = (count: number, outcome: Outcome, over?: Partial<GameRecord>) => Array.from({ length: count }, () => game(outcome, over));
const report = (games: GameRecord[], analyses = new Map<string, GameAnalysis>()) => findLeaks(importStats(games), analysedStats(games, analyses), games.length);
const caro = { opening: { name: 'Caro-Kann Defense' }, playerColor: 'black' as Color };

describe('import statistics', () => {
  it('counts draws as half a point and leaves out unknown results', () => {
    expect(resultsOf([...many(1, 'win'), ...many(2, 'draw'), ...many(1, 'loss'), ...many(3, 'unknown')])).toMatchObject({ wins: 1, draws: 2, losses: 1, score: 0.5 });
    expect(resultsOf([]).score).toBe(0);
  });

  it('groups variations of an opening, but keeps the colours apart', () => {
    const { openings } = importStats([
      game('win', { opening: { name: 'Sicilian Defense: Najdorf' } }),
      game('loss', { opening: { name: 'Sicilian Defense: Dragon' } }),
      game('loss', { opening: { name: 'Sicilian Defense' }, playerColor: 'black' }),
    ]);
    expect(openings.map((o) => [o.name, o.color, o.games.length])).toEqual([['Sicilian Defense', 'white', 2], ['Sicilian Defense', 'black', 1]]);
  });
});

describe('leaks from results', () => {
  it('says nothing about small samples, however bad they look', () => {
    const { leaks, gaps } = report([...many(7, 'loss', caro), ...many(7, 'win')]);
    expect(leaks).toEqual([]);
    expect(gaps.length).toBeGreaterThan(0);
  });

  it('says nothing when results are even', () => {
    const even = [...many(15, 'win'), ...many(15, 'loss'), ...many(14, 'win', caro), ...many(16, 'loss', caro)];
    expect(report(even).leaks).toEqual([]);
  });

  it('calls a modest sample an early sign and a large one a clear pattern', () => {
    const rest = [...many(16, 'win'), ...many(12, 'loss')];
    const early = report([...rest, ...many(2, 'win', caro), ...many(8, 'loss', caro)]).leaks.find((l) => l.kind === 'opening');
    expect(early).toMatchObject({ title: 'The Caro-Kann Defense as Black', strength: 'early', sample: '10 games: 2 won, 0 drawn, 8 lost' });
    const clear = report([...rest, ...rest.map((g) => ({ ...g, key: `${g.key}b` })), ...many(4, 'win', caro), ...many(26, 'loss', caro)]).leaks.find((l) => l.kind === 'opening');
    expect(clear?.strength).toBe('clear');
    expect(clear?.games).toHaveLength(30);
  });

  it('allows for White’s natural edge', () => {
    const black = { playerColor: 'black' as Color, opening: { name: 'Other' } };
    const small = [...many(27, 'win'), ...many(23, 'loss'), ...many(23, 'win', black), ...many(27, 'loss', black)];
    expect(report(small).leaks.filter((l) => l.kind === 'color')).toEqual([]);
  });

  it('notices games lost on time', () => {
    const { leaks } = report([...many(12, 'win'), ...many(8, 'loss'), ...many(6, 'loss', { termination: 'time' })]);
    expect(leaks.find((l) => l.kind === 'lost-on-time')).toMatchObject({ sample: '6 of 14 losses', strength: 'early' });
  });
});

// Twelve quiet moves each; the evaluations decide what counts as a blunder.
const SHUFFLE = Array.from({ length: 12 }, (_, i) => (i % 2 ? ['Ng1', 'Ng8'] : ['Nf3', 'Nf6'])).flat();
function analysed(outcome: Outcome, whiteEvals: (ply: number) => number, over: Partial<GameRecord> = {}): [GameRecord, GameAnalysis] {
  const g = game(outcome, { sans: SHUFFLE, ...over });
  const evals = Array.from({ length: SHUFFLE.length + 1 }, (_, i): PositionEval => ({ cp: whiteEvals(i), pv: ['a2a3'] }));
  return [g, { key: g.key, version: 1, nodes: 1, createdAt: 0, evals, candidates: {} }];
}
const run = (pairs: [GameRecord, GameAnalysis][]) => report(pairs.map(([g]) => g), new Map(pairs.map(([g, a]) => [g.key, a])));

describe('leaks from analysed games', () => {
  // One blunder on White's 11th move, while the clock is nearly empty.
  const clocks = SHUFFLE.map((_, i) => (i < 14 ? 100 : 5));
  const collapse = () => analysed('loss', (ply) => (ply > 20 ? -400 : 0), { initial: 180, clocks });

  it('compares blunder rates, not blunder counts, in time trouble', () => {
    const pairs = Array.from({ length: 12 }, collapse);
    const stats = analysedStats(pairs.map(([g]) => g), new Map(pairs.map(([g, a]) => [g.key, a])));
    expect(stats.hurried).toMatchObject({ moves: 48, blunders: 12 });
    expect(stats.unhurried).toMatchObject({ moves: 96, blunders: 0 });
    const leak = run(pairs).leaks.find((l) => l.kind === 'time-trouble');
    expect(leak).toMatchObject({ strength: 'early', puzzles: { set: 'time-trouble' } });
    expect(leak?.sample).toBe('12 blunders in 48 moves, from 12 analysed games');
  });

  it('asks for more data when there are few hurried moves or no clocks', () => {
    expect(run(Array.from({ length: 6 }, collapse)).gaps.join()).toContain('24 moves while short of time');
    expect(run(Array.from({ length: 6 }, () => analysed('loss', () => 0))).gaps.join()).toContain('no clock data');
  });

  it('asks for more analysed games first', () => {
    const pairs = [collapse(), collapse()];
    const waiting = many(3, 'win');
    const analyses = new Map(pairs.map(([g, a]) => [g.key, a]));
    expect(report([...pairs.map(([g]) => g), ...waiting], analyses).gaps.join()).toContain('analyse 3 more games');
    expect(run(pairs).gaps.join()).toContain('Import more to see them');
  });

  it('finds winning positions that weren’t won', () => {
    const won = () => analysed('win', (ply) => (ply > 10 ? 700 : 0));
    const lost = () => analysed('loss', (ply) => (ply > 10 && ply < 20 ? 700 : 0));
    const result = run([...Array.from({ length: 4 }, won), ...Array.from({ length: 3 }, lost)]);
    expect(result.leaks.find((l) => l.kind === 'slipped-wins')).toMatchObject({ evidence: 'You were clearly winning in 7 games and didn’t win 3 of them.' });
  });

  it('ignores a single lucky evaluation spike', () => {
    const blip = analysed('loss', (ply) => (ply === 11 ? 900 : 0));
    expect(analysedStats([blip[0]], new Map([[blip[0].key, blip[1]]])).winning).toEqual([]);
  });
});
