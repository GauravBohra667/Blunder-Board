import { afterAll, describe, expect, it, vi } from 'vitest';
import { checkAnswer, quickVerdict } from '../../src/analysis/answer';
import { analyseGame } from '../../src/analysis/analyseGame';
import { inTimeTrouble } from '../../src/analysis/clock';
import { buildPuzzles, hintsFor } from '../../src/analysis/puzzles';
import { dayFrom, isDue, LADDER, newReview, schedule } from '../../src/analysis/srs';
import { nodeEngine } from '../../src/engine/node';
import type { Engine } from '../../src/engine/engine';
import { pickPuzzles } from '../../src/state/practice';
import type { GameAnalysis, GameRecord, PositionEval, Puzzle } from '../../src/types';

const ev = (cp: number, ...pv: string[]): PositionEval => ({ cp, pv });
const base = { id: 'me|g', key: 'g', owner: 'me', playerColor: 'white', sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+', 'Kxf7'] } as GameRecord;

/** White throws the queen away on move 3 (index 4). */
function analysis(options: { before?: PositionEval; after?: PositionEval; candidates?: PositionEval[] } = {}): GameAnalysis {
  const before = options.before ?? ev(30, 'g1f3');
  const after = options.after ?? ev(-900, 'e8f7');
  return {
    key: 'g', version: 1, nodes: 1, createdAt: 0,
    evals: [ev(30, 'e2e4'), ev(30, 'e7e5'), ev(20, 'd1h5'), ev(20, 'b8c6'), before, after, ev(-900, 'g1f3')],
    candidates: { 4: options.candidates ?? [before, ev(10, 'b1c3'), ev(-60, 'h5f3'), ev(-300, 'a2a3')] },
  };
}

describe('building puzzles', () => {
  it('starts just before the blunder and keeps the punishing line', () => {
    const { puzzles, skipped } = buildPuzzles(base, analysis());
    expect(skipped).toEqual([]);
    expect(puzzles).toHaveLength(1);
    expect(puzzles[0]).toMatchObject({ id: 'me|g#4', color: 'white', playedSan: 'Qxf7+', lastUci: 'b8c6', refutation: ['e8f7'] });
    expect(puzzles[0].fen.split(' ')[1]).toBe('w');
    expect(puzzles[0].candidates.map((c) => c.san)).toEqual(['Nf3', 'Nc3', 'Qf3', 'a3']);
  });

  it('only uses the player’s own blunders', () => {
    expect(buildPuzzles({ ...base, playerColor: 'black' }, analysis()).puzzles).toHaveLength(0);
  });

  it('skips positions that were already lost', () => {
    expect(buildPuzzles(base, analysis({ before: ev(-450, 'g1f3'), after: { mate: -1, pv: ['e8f7'] }, candidates: [ev(-450, 'g1f3'), ev(-700, 'b1c3')] }))).toMatchObject({ puzzles: [], skipped: ['already-lost'] });
  });

  it('skips positions that were still easily winning', () => {
    expect(buildPuzzles(base, analysis({ before: { mate: 4, pv: ['g1f3'] }, after: ev(400, 'e8f7') })).skipped).toEqual(['still-winning']);
  });

  it('skips positions where nearly every move is fine', () => {
    const same = ['g1f3', 'b1c3', 'f1c4', 'd2d3', 'a2a3'].map((move) => ev(30, move));
    expect(buildPuzzles(base, analysis({ candidates: same })).skipped).toEqual(['many-good-moves']);
  });

  it('skips blunders that a closer look clears', () => {
    expect(buildPuzzles(base, analysis({ candidates: [ev(30, 'g1f3'), ev(0, 'h5f7')] })).skipped).toEqual(['not-clear']);
  });

  it('skips forced moves', () => {
    // White is in check on h1 and has exactly one legal move.
    const game = { ...base, startFen: '6rk/8/8/8/8/8/r7/6qK w - - 0 1', sans: ['Kxg1'] } as GameRecord;
    const forced: GameAnalysis = { ...analysis(), evals: [ev(0, '0000'), ev(-900, 'a2a1')], candidates: { 0: [ev(0, 'h1g1')] } };
    expect(buildPuzzles({ ...game, startFen: '7k/8/8/8/8/8/r7/6qK w - - 0 1' }, forced).skipped).toEqual(['forced']);
  });

  it('gives an idea first, then the piece', () => {
    const [idea, piece] = hintsFor(buildPuzzles(base, analysis()).puzzles[0]);
    expect(idea.text).toContain('Kxf7');
    expect(idea.square).toBeUndefined();
    expect(piece).toEqual({ text: 'Try moving your knight on g1.', square: 'g1' });
  });
});

describe('checking answers', () => {
  const [puzzle] = buildPuzzles(base, analysis()).puzzles;
  const engineSaying = (evaluation: PositionEval) => ({ search: vi.fn(async () => [evaluation]) }) as unknown as Engine & { search: ReturnType<typeof vi.fn> };

  it('accepts the best move and any move nearly as good', () => {
    expect(quickVerdict(puzzle, 'g1f3')?.result).toBe('best');
    expect(quickVerdict(puzzle, 'b1c3')?.result).toBe('good');
  });

  it('rejects weaker moves, and says so when the game move is repeated', () => {
    expect(quickVerdict(puzzle, 'h5f3')?.result).toBe('wrong');
    expect(quickVerdict(puzzle, 'h5f7')).toMatchObject({ result: 'wrong', repeated: true });
    // Not in the list, but the list already ends with moves that aren't good enough.
    expect(quickVerdict(puzzle, 'h2h4')).toEqual({ result: 'wrong' });
  });

  it('asks the engine about a move it hasn’t scored', async () => {
    const open = { ...puzzle, candidates: puzzle.candidates.slice(0, 2) };
    const good = engineSaying(ev(15, 'e8e7'));
    expect(await checkAnswer(open, 'f1c4', good, { nodes: 1 })).toMatchObject({ result: 'good' });
    expect(good.search).toHaveBeenCalledOnce();
    expect(await checkAnswer(open, 'a2a4', engineSaying(ev(-500, 'g8f6')), { nodes: 1 })).toMatchObject({ result: 'wrong' });
  });

  it('scores from Black’s side in Black’s puzzles', async () => {
    const black: Puzzle = { ...puzzle, color: 'black', fen: puzzle.fen.replace(' w ', ' b '), playedUci: 'a7a6', candidates: [{ uci: 'g8f6', san: 'Nf6', win: 90, eval: ev(-600, 'g8f6') }] };
    expect(await checkAnswer(black, 'g7g6', engineSaying(ev(-600, 'h5f3')), { nodes: 1 })).toMatchObject({ result: 'good' });
    expect(await checkAnswer(black, 'g7g6', engineSaying(ev(600, 'h5f3')), { nodes: 1 })).toMatchObject({ result: 'wrong' });
  });

  it('always accepts checkmate and never accepts stalemate in a winning position', () => {
    const mate: Puzzle = { ...puzzle, fen: '7k/8/5QK1/8/8/8/8/8 w - - 0 1', playedUci: 'f6a1', candidates: [{ uci: 'f6g7', san: 'Qg7#', win: 100, eval: { mate: 1, pv: ['f6g7'] } }] };
    expect(quickVerdict(mate, 'f6f8')).toMatchObject({ result: 'good', win: 100 });
    expect(quickVerdict(mate, 'f6f7')).toMatchObject({ result: 'wrong', win: 50 });
  });

  describe('with the real engine', () => {
    const engine = nodeEngine();
    afterAll(() => engine.close());
    it('goes from a game to a puzzle to a checked answer', async () => {
      const game = { ...base, sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'], playerColor: 'black' } as GameRecord;
      const result = buildPuzzles(game, await analyseGame(game, engine, { nodes: 60_000 }));
      expect(result.puzzles).toHaveLength(1);
      const [real] = result.puzzles;
      expect(real.playedSan).toBe('Nf6');
      expect((await checkAnswer(real, 'g7g6', engine, { nodes: 60_000 })).result).not.toBe('wrong');
      expect((await checkAnswer(real, 'a7a6', engine, { nodes: 60_000 })).result).toBe('wrong');
    });
  });
});

describe('spaced repetition', () => {
  const now = new Date(2026, 2, 10, 15, 30).getTime();
  const days = (state: { due: number | null }) => Math.round((state.due! - dayFrom(now, 0)) / 86_400_000);

  it('retires puzzles solved cleanly the first time', () => {
    expect(schedule(newReview(), 'clean', now)).toMatchObject({ status: 'done', due: null, attempts: 1, solved: 1 });
  });

  it('brings missed puzzles back tomorrow, and hinted ones in three days', () => {
    expect(days(schedule(newReview(), 'missed', now))).toBe(1);
    expect(days(schedule(newReview(), 'helped', now))).toBe(3);
  });

  it('climbs the ladder, then finishes', () => {
    let state = schedule(newReview(), 'missed', now);
    let clock = now;
    const gaps: number[] = [];
    while (state.status === 'learning') {
      gaps.push(Math.round((state.due! - dayFrom(clock, 0)) / 86_400_000));
      clock = state.due! + 3_600_000;
      expect(isDue(state, clock)).toBe(true);
      state = schedule(state, 'clean', clock);
    }
    expect(gaps).toEqual(LADDER);
    expect(state.status).toBe('done');
  });

  it('starts again after a miss, even for finished puzzles', () => {
    expect(schedule({ ...newReview(), status: 'learning', stage: 3, due: now - 1 }, 'missed', now).stage).toBe(0);
    expect(schedule({ ...newReview(), status: 'done' }, 'missed', now).status).toBe('learning');
  });

  it('doesn’t reward practising early', () => {
    const early = { ...newReview(), status: 'learning' as const, stage: 2, due: now + 1e8 };
    expect(schedule(early, 'clean', now)).toMatchObject({ stage: 2, due: early.due });
  });

  it('is due from the morning of the day', () => {
    const state = schedule(newReview(), 'missed', now);
    expect(isDue(state, new Date(2026, 2, 11, 0, 1).getTime())).toBe(true);
    expect(isDue(state, new Date(2026, 2, 10, 23, 59).getTime())).toBe(false);
  });

  it('puts due puzzles first', () => {
    const make = (id: string, review: Partial<Puzzle['review']>) => ({ id, createdAt: 0, review: { ...newReview(), ...review } }) as Puzzle;
    const all = [make('done', { status: 'done' }), make('new', {}), make('due', { status: 'learning', due: now - 5 }), make('later', { status: 'learning', due: now + 5 })];
    expect(pickPuzzles(all, { set: 'today' }, now).map((p) => p.id)).toEqual(['due', 'new']);
    expect(pickPuzzles(all, { set: 'all' }, now).map((p) => p.id)).toEqual(['due', 'new', 'later', 'done']);
  });
});

describe('time trouble', () => {
  const game = { ...base, initial: 300, clocks: [300, 300, 200, 200, 25, 200] } as GameRecord;
  it('looks at the clock before the move, not after it', () => {
    expect(inTimeTrouble(game, 0)).toBe(false);
    expect(inTimeTrouble(game, 4)).toBe(false);
    expect(inTimeTrouble({ ...game, sans: [...game.sans, 'x'] }, 6)).toBe(true);
    expect(inTimeTrouble({ ...game, clocks: undefined }, 4)).toBeUndefined();
  });
});
