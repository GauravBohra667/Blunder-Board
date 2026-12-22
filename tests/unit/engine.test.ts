import { afterAll, describe, expect, it } from 'vitest';
import { analyseGame } from '../../src/analysis/analyseGame';
import { judgeGame } from '../../src/analysis/judge';
import { Engine, EngineError, type EnginePort } from '../../src/engine/engine';
import { nodeEngine } from '../../src/engine/node';
import type { GameRecord } from '../../src/types';

// These use the real Stockfish build that ships with the app.
describe('real engine', () => {
  const engine = nodeEngine();
  afterAll(() => engine.close());
  const nodes = 60_000;

  it('finds mates for either side, scored for White', async () => {
    const [white] = await engine.search('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', { nodes });
    expect(white).toMatchObject({ mate: 1 });
    expect(white.pv[0]).toBe('a1a8');
    const [black] = await engine.search('r3k3/8/8/8/8/8/5PPP/6K1 b - - 0 1', { nodes });
    expect(black).toMatchObject({ mate: -1 });
  });

  it('gives several moves, best first', async () => {
    const found = await engine.search('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4', { nodes, multipv: 3 });
    expect(found).toHaveLength(3);
    expect(found[0]).toMatchObject({ mate: 1, pv: ['f3f7'] });
  });

  it('serves urgent searches first and can cancel', async () => {
    const order: string[] = [];
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const stop = new AbortController();
    const first = engine.search(start, { nodes }).then(() => order.push('running'));
    const background = engine.search(start, { nodes }).then(() => order.push('background'));
    const urgent = engine.search(start, { nodes, priority: 5 }).then(() => order.push('urgent'));
    const cancelled = engine.search(start, { nodes, signal: stop.signal });
    stop.abort(new Error('stopped'));
    await expect(cancelled).rejects.toThrow('stopped');
    await Promise.all([first, background, urgent]);
    expect(order).toEqual(['running', 'urgent', 'background']);

    const long = new AbortController();
    const search = engine.search(start, { nodes: 50_000_000, signal: long.signal });
    setTimeout(() => long.abort(new Error('enough')), 100);
    await expect(search).rejects.toThrow('enough');
  });

  it('analyses a game and finds the blunder', async () => {
    const game = { key: 'fool', playerColor: 'white', sans: ['f3', 'e5', 'g4', 'Qh4#'] } as GameRecord;
    const seen: number[] = [];
    const analysis = await analyseGame(game, engine, { nodes, onProgress: (evals) => seen.push(evals.length) });
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(analysis.evals[3].mate).toBe(-1);
    expect(analysis.evals[4].over).toBe('black');
    expect(judgeGame(game, analysis.evals)[2].label).toBe('blunder');
    expect(analysis.candidates[2].length).toBeGreaterThan(1);
  });
});

it('fails clearly when the engine can’t start, then recovers', async () => {
  let opened = 0;
  const flaky = new Engine((): EnginePort => {
    const broken = ++opened === 1;
    const port: EnginePort = { onLine: () => {}, onFail: () => {}, close: () => {}, send: (command) => queueMicrotask(() => {
      if (broken) port.onFail('No engine');
      else if (command === 'uci') port.onLine('uciok');
      else if (command.startsWith('go')) { port.onLine('info depth 1 score cp 10 pv e2e4'); port.onLine('bestmove e2e4'); }
    }) };
    return port;
  });
  await expect(flaky.search('8/8/8/8/8/8/8/8 w - - 0 1', { nodes: 1 })).rejects.toBeInstanceOf(EngineError);
  await expect(flaky.search('8/8/8/8/8/8/8/8 w - - 0 1', { nodes: 1 })).resolves.toHaveLength(1);
});
