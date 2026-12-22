import { describe, expect, it } from 'vitest';
import { finalEval } from '../../src/analysis/analyseGame';
import { judgeGame, judgeMove, labelFor, phaseOf } from '../../src/analysis/judge';
import { lineToSan, numberedLine, replay } from '../../src/analysis/replay';
import { describeEval, formatEval, winChance, winFromCp } from '../../src/analysis/winprob';
import { parseInfo } from '../../src/engine/uci';
import type { GameRecord, PositionEval } from '../../src/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const cp = (value: number, best = '0000'): PositionEval => ({ cp: value, pv: [best] });
const mate = (value: number): PositionEval => ({ mate: value, pv: ['0000'] });

describe('winning chance', () => {
  it('matches Lichess’s curve', () => {
    expect(winFromCp(0)).toBe(50);
    expect(winFromCp(100)).toBeCloseTo(59.1, 1);
    expect(winFromCp(300)).toBeCloseTo(75.1, 1);
    expect(winFromCp(-300)).toBeCloseTo(24.9, 1);
  });

  it('is symmetrical between the sides', () => {
    for (const score of [-250, 0, 40, 900]) expect(winChance(cp(score), 'white') + winChance(cp(score), 'black')).toBeCloseTo(100);
  });

  it('treats forced mates as certain and finished games as final', () => {
    expect(winChance(mate(3), 'white')).toBe(100);
    expect(winChance(mate(3), 'black')).toBe(0);
    expect(winChance(mate(-1), 'black')).toBe(100);
    expect(winChance({ over: 'black', pv: [] }, 'white')).toBe(0);
    expect(winChance({ over: 'draw', pv: [] }, 'black')).toBe(50);
  });

  it('formats scores', () => {
    expect([cp(130), cp(-40), cp(0), mate(5), mate(-2)].map(formatEval)).toEqual(['+1.3', '-0.4', '0.0', '#5', '#-2']);
    expect(describeEval(mate(-2))).toBe('Black can force checkmate in 2');
    expect(describeEval(cp(-200))).toBe('Black is clearly better');
  });
});

describe('labels', () => {
  it('uses 5, 10 and 15 points', () => {
    expect([4.99, 5, 9.99, 10, 14.99, 15, 60].map(labelFor)).toEqual([undefined, 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder', 'blunder']);
  });

  it('scores the move from the mover’s side', () => {
    const black = START.replace(' w ', ' b ');
    // White's advantage grows from 0 to +3: bad for Black, fine for White.
    expect(judgeMove(black, 'e7e5', 1, cp(0), cp(300))).toMatchObject({ color: 'black', label: 'blunder' });
    expect(judgeMove(START, 'e2e4', 0, cp(0), cp(300))).toMatchObject({ color: 'white', drop: 0, label: undefined });
  });

  it('calls a thrown-away mate a blunder only when the win is in doubt', () => {
    expect(judgeMove(START, 'a2a3', 0, mate(2), cp(1500)).label).toBeUndefined();
    expect(judgeMove(START, 'a2a3', 0, mate(2), cp(100)).label).toBe('blunder');
  });

  it('spots walking into mate', () => {
    expect(judgeMove(START, 'f2f3', 0, cp(0), mate(-2))).toMatchObject({ label: 'blunder', winAfter: 0 });
  });

  it('never blames the engine’s own first choice', () => {
    expect(judgeMove(START, 'e2e4', 0, cp(200, 'e2e4'), cp(-200)).label).toBeUndefined();
  });

  it('judges a whole game and tolerates missing evaluations', () => {
    const game = { sans: ['f3', 'e5', 'g4', 'Qh4#'] } as GameRecord;
    const evals = [cp(20), cp(-80), cp(-70), mate(-1), { over: 'black', pv: [] } as PositionEval];
    expect(judgeGame(game, evals).map((m) => m.label)).toEqual(['inaccuracy', undefined, 'blunder', undefined]);
    expect(judgeGame(game, evals.slice(0, 2))).toHaveLength(1);
    expect(judgeGame(game, [])).toEqual([]);
  });
});

describe('phases and finished positions', () => {
  it('splits the game', () => {
    expect(phaseOf(START, 0)).toBe('opening');
    expect(phaseOf(START, 20)).toBe('middlegame');
    expect(phaseOf('4k3/8/8/8/8/8/4P3/R3K2R w - - 0 1', 8)).toBe('endgame');
  });

  it('knows when the game is over', () => {
    expect(finalEval('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1')?.over).toBe('white');
    expect(finalEval('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')?.over).toBe('draw');
    expect(finalEval(START)).toBeNull();
  });
});

describe('engine output', () => {
  it('flips scores when Black is to move', () => {
    const line = 'info depth 12 seldepth 20 multipv 2 score cp 35 nodes 100 pv e7e5 g1f3';
    expect(parseInfo(line, false)).toEqual({ multipv: 2, eval: { cp: 35, pv: ['e7e5', 'g1f3'] } });
    expect(parseInfo(line, true)?.eval.cp).toBe(-35);
    expect(parseInfo('info depth 3 score mate -2 pv h7h8', true)?.eval.mate).toBe(2);
  });

  it('ignores bounds and progress lines', () => {
    expect(parseInfo('info depth 9 score cp 20 lowerbound nodes 1 pv e2e4', false)).toBeNull();
    expect(parseInfo('info depth 9 currmove e2e4', false)).toBeNull();
    expect(parseInfo('bestmove e2e4', false)).toBeNull();
  });
});

describe('replay and move lists', () => {
  it('gives a position before and after every move', () => {
    const { fens, ucis } = replay({ sans: ['e4', 'e5', 'Nf3'] });
    expect(fens).toHaveLength(4);
    expect(ucis).toEqual(['e2e4', 'e7e5', 'g1f3']);
  });

  it('writes engine lines in standard notation', () => {
    const { fens } = replay({ sans: ['e4'] });
    const sans = lineToSan(fens[1], ['e7e5', 'g1f3', 'b8c6', 'a1a8']);
    expect(sans).toEqual(['e5', 'Nf3', 'Nc6']);
    expect(numberedLine(fens[1], sans)).toBe('1... e5 2. Nf3 Nc6');
  });
});
