// Copies the lite single-threaded Stockfish build into public/engine so Vite serves it as-is.
// The worker script looks for a .wasm file with the same name next to it.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const pkg = dirname(createRequire(import.meta.url).resolve('stockfish/package.json'));
mkdirSync('public/engine', { recursive: true });
for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  cpSync(join(pkg, 'bin', file), join('public/engine', file));
}
cpSync(join(pkg, 'Copying.txt'), 'public/engine/LICENSE.txt');
