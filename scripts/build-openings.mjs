// Regenerates src/data/openings.json from lichess-org/chess-openings (CC0).
// Usage: node scripts/build-openings.mjs
import { writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const base = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const byPosition = {};
let rows = 0;
for (const volume of ['a', 'b', 'c', 'd', 'e']) {
  const res = await fetch(`${base}${volume}.tsv`);
  if (!res.ok) throw new Error(`${volume}.tsv: HTTP ${res.status}`);
  for (const line of (await res.text()).trim().split('\n').slice(1)) {
    const [eco, name, pgn] = line.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    // Board and side to move are enough to recognise an opening, including by transposition.
    byPosition[chess.fen().split(' ').slice(0, 2).join(' ')] = `${eco} ${name}`;
    rows++;
  }
}
writeFileSync('src/data/openings.json', JSON.stringify(byPosition));
console.log(`${rows} openings, ${Object.keys(byPosition).length} positions`);
