import { describe, expect, it } from 'vitest';
import { hashText, outcomeFor, parseClock, parseDate, parsePgn, readPgnFile, recordsForPlayer, splitPgn } from '../../src/import/pgn';

const game = (white: string, black: string, result: string, moves: string, extra = '') =>
  `[Event "Test"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n${extra}\n${moves} ${result}\n`;

const A = game('Ann', 'Bob', '1-0', '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#');
const B = game('Cat', 'Ann', '1/2-1/2', '1. d4 d5 2. c4 e6');

describe('splitPgn', () => {
  it('splits several games, with or without blank lines and with Windows line endings', () => {
    expect(splitPgn(`${A}\n${B}`)).toHaveLength(2);
    expect(splitPgn(A + B)).toHaveLength(2);
    expect(splitPgn(`${A}\n${B}`.replaceAll('\n', '\r\n'))).toHaveLength(2);
  });

  it('accepts bare moves without tags', () => {
    expect(splitPgn('1. e4 e5 2. Nf3')).toEqual(['1. e4 e5 2. Nf3']);
  });

  it('is not fooled by tags inside a multi-line comment', () => {
    const tricky = game('A', 'B', '*', '1. e4 {see\n[Event "Not a new game"]\n} e5');
    expect(splitPgn(tricky)).toHaveLength(1);
  });

  it('returns nothing for empty text', () => {
    expect(splitPgn('  \n\n')).toEqual([]);
  });
});

describe('parseClock', () => {
  it('reads hours, minutes, seconds and fractions', () => {
    expect(parseClock('[%clk 1:02:03]')).toBe(3723);
    expect(parseClock('[%clk 0:00:31.9]')).toBeCloseTo(31.9);
    expect(parseClock('good move [%eval 0.3] [%clk 0:05:00]')).toBe(300);
    expect(parseClock('no clock')).toBeNull();
  });
});

describe('parsePgn', () => {
  it('matches clocks to the right moves', () => {
    const parsed = parsePgn(game('A', 'B', '*', '1. e4 {[%clk 0:03:00]} 1... e5 {[%clk 0:02:58]} 2. Nf3 {[%clk 0:02:55.5]}'));
    expect(parsed.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(parsed.clocks).toEqual([180, 178, 175.5]);
  });

  it('ignores side variations and annotation glyphs', () => {
    const parsed = parsePgn(game('A', 'B', '*', '1. e4! e5 (1... c5 2. Nf3 (2. c3)) 2. Nf3 $1 Nc6'));
    expect(parsed.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('copes with quotes in names', () => {
    expect(parsePgn(game('Ann \\"Ace\\" Lee', 'B', '*', '1. e4 e5')).headers.White).toBe("Ann 'Ace' Lee");
  });

  it('starts from a custom position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const parsed = parsePgn(game('A', 'B', '*', '1. e4 Kd7', `[SetUp "1"]\n[FEN "${fen}"]\n`));
    expect(parsed.moves[0].before).toBe(fen);
  });

  it('rejects illegal moves', () => {
    expect(() => parsePgn(game('A', 'B', '*', '1. e5'))).toThrow();
  });
});

describe('small helpers', () => {
  it('works out the result for each side', () => {
    expect(outcomeFor('1-0', 'white')).toBe('win');
    expect(outcomeFor('1-0', 'black')).toBe('loss');
    expect(outcomeFor('1/2-1/2', 'black')).toBe('draw');
    expect(outcomeFor('*', 'white')).toBe('unknown');
  });

  it('treats partial dates as unknown', () => {
    expect(parseDate({ Date: '2024.??.??' })).toBeNull();
    expect(parseDate({ UTCDate: '2024.03.02', UTCTime: '10:00:00' })).toBe(Date.UTC(2024, 2, 2, 10));
  });

  it('hashes consistently', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
  });
});

describe('readPgnFile', () => {
  it('counts broken games instead of failing, and finds the most frequent player', async () => {
    const file = await readPgnFile([A, B, game('X', 'Y', '*', '1. e9 nonsense')].join('\n'));
    expect(file.games).toHaveLength(2);
    expect(file.skipped).toBe(1);
    expect(file.names[0]).toEqual({ name: 'Ann', count: 2 });
  });

  it('skips Chess960', async () => {
    const variant = game('A', 'B', '*', '1. e4 e5', '[Variant "Chess960"]\n');
    await expect(readPgnFile(variant)).rejects.toMatchObject({ code: 'bad-pgn' });
  });

  it('explains empty and unreadable input', async () => {
    await expect(readPgnFile('')).rejects.toMatchObject({ code: 'bad-pgn' });
    await expect(readPgnFile('hello there')).rejects.toMatchObject({ code: 'bad-pgn' });
  });

  it('builds records from the chosen player’s side', async () => {
    const records = await recordsForPlayer(await readPgnFile(A + B), 'ann');
    expect(records.map((r) => [r.playerColor, r.outcome, r.termination])).toEqual([
      ['white', 'win', 'checkmate'],
      ['black', 'draw', 'draw'],
    ]);
    expect(records[1].opening.name).toBe("Queen's Gambit Declined");
    expect(records[0].id).toBe(`pgn:ann|${records[0].key}`);
  });
});
