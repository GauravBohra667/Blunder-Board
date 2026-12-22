import type { Move } from 'chess.js';

export interface Opening {
  eco?: string;
  name: string;
}

type Book = Record<string, string>;
let book: Promise<Book> | undefined;

/** The opening book is about 60 KB compressed, so it is only fetched when games are imported. */
function loadBook(): Promise<Book> {
  book ??= import('../data/openings.json').then((m) => m.default as Book);
  return book;
}

/** Names the opening from the last known position reached, so transpositions are recognised. */
export async function findOpening(moves: Pick<Move, 'after'>[], fallback?: string): Promise<Opening> {
  const known = await loadBook();
  for (let i = Math.min(moves.length, 40) - 1; i >= 0; i--) {
    const hit = known[moves[i].after.split(' ', 2).join(' ')];
    if (hit) return { eco: hit.slice(0, 3), name: hit.slice(4) };
  }
  return { name: fallback?.trim() || 'Unknown opening' };
}

/** "Sicilian Defense: Najdorf Variation" -> "Sicilian Defense" */
export function openingFamily(name: string): string {
  return name.split(/[:,]/, 1)[0].trim();
}
