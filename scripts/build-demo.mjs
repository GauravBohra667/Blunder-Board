// Builds src/data/demo.json from a file of Lichess games (one JSON object per line, CC0).
// Player names and links are removed; moves, clocks, ratings and
// results are untouched. Uses the app's own import and analysis code.
// Usage: node scripts/build-demo.mjs <games.ndjson> <username>
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const [file, username] = process.argv.slice(2);
const WORKERS = 6;
const LEFT_FOR_VISITOR = 3;
const ANALYSED = 45;

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { fromLichess } = await vite.ssrLoadModule('/src/import/lichess.ts');
const { analyseGame } = await vite.ssrLoadModule('/src/analysis/analyseGame.ts');
const { nodeEngine } = await vite.ssrLoadModule('/src/engine/node.ts');

const all = [];
for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
  const game = await fromLichess(JSON.parse(line), username);
  if (game && game.sans.length >= 30 && game.sans.length <= 130) all.push(game);
}
// Every game counts towards the results. Only the newest ones are analysed, which keeps the file small.
const chosen = all.sort((a, b) => b.playedAt - a.playedAt);

const opponents = new Map();
const games = chosen.map((game, i) => {
  const rename = (player, mine) => {
    if (mine) return { ...player, name: 'Demo player' };
    if (!opponents.has(player.name)) opponents.set(player.name, `Opponent ${opponents.size + 1}`);
    return { ...player, name: opponents.get(player.name) };
  };
  const key = `demo-${i + 1}`;
  const { url: _url, ...rest } = game;
  return {
    ...rest, key, id: `demo|${key}`, owner: 'demo', source: 'demo',
    white: rename(game.white, game.playerColor === 'white'),
    black: rename(game.black, game.playerColor === 'black'),
  };
});

const analyses = [];
const queue = games.slice(LEFT_FOR_VISITOR, LEFT_FOR_VISITOR + ANALYSED);
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const engine = nodeEngine();
  for (let game = queue.shift(); game; game = queue.shift()) {
    analyses.push(await analyseGame(game, engine, { nodes: 250_000 }));
    console.log(`${analyses.length}/${ANALYSED} ${game.key}`);
  }
  engine.close();
}));

writeFileSync('src/data/demo.json', JSON.stringify({ games, analyses }));
await vite.close();
process.exit(0);
