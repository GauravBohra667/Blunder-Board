# Blunder Board

Find the leaks in your chess, and turn your own blunders into puzzles.

**[Open Blunder Board](https://blunder-board.netlify.app)** and type your Lichess or Chess.com username, or press **Try a demo**. There's nothing to install and no account to make.

![Reviewing a game: the board, the move that went wrong and the line that punishes it](docs/review.png)

| Solve your own blunders | Find your leaks | On your phone |
|---|---|---|
| ![A puzzle made from a real blunder](docs/puzzle.png) | ![The Leak Finder's three biggest leaks](docs/leaks.png) | ![Reviewing a blunder on a phone](docs/mobile.png) |

## Features

- **Import** recent games from Lichess or Chess.com by username, or paste or upload a PGN.
- **Review** a game with Stockfish. See your winning chance move by move, where it dropped, what was better, and how the mistake gets punished.
- **Solve** puzzles made from your own blunders. Any move nearly as good as the best one counts. Hints come before the solution.
- **Remember** what you missed. Puzzles come back after 1, 3, 7, 14 and 30 days.
- **Find leaks**: results by opening, colour and time control, blunders by phase and in time trouble, and wins that slipped away. Each one shows its evidence and sample size.
- **Extras**: background analysis of your last 10 games, a daily streak, a summary picture, puzzle export as PGN, full backup and restore, board themes, sounds and keyboard shortcuts (press `?`).

## Privacy

Blunder Board has no server, accounts, cookies, analytics or tracking. Games, analysis and puzzles are stored in your browser and never uploaded.

The only outside requests go to `lichess.org` or `api.chess.com`, when you ask for games. They include the username you typed, and those sites can see your IP address, as with any visit. The published page also carries a security policy that blocks requests to anywhere else.

The live site is hosted by Netlify, which can see your IP address like any web host. Its free plan adds the "Powered by Netlify" badge in the corner.

## How it works

Everything runs in the browser: a React and TypeScript app, Stockfish compiled to WebAssembly, and IndexedDB for storage.

1. **Import.** Games come from the public [Lichess API](https://lichess.org/api), streamed as one JSON object per line, and the [Chess.com Published-Data API](https://www.chess.com/news/view/published-data-api), read one monthly archive at a time, newest first. Requests never run in parallel. chess.js replays every game to check its moves. Openings are named by looking up positions rather than move order, so transpositions are recognised.
2. **Engine.** The lite, single-threaded build of Stockfish 19 runs in a Web Worker, so the page stays responsive, and is driven over [UCI](https://en.wikipedia.org/wiki/Universal_Chess_Interface). Searches wait in a priority queue: a puzzle answer goes ahead of the game on screen, which goes ahead of background analysis. Each position gets a fixed node budget (100,000, 250,000 or 800,000, set by the analysis strength) instead of a time limit, so a slow phone searches as much as a fast PC.
3. **Winning chance.** Scores are converted to White's point of view, capped at ±1000 centipawns, and turned into a percentage with [Lichess's formula](https://lichess.org/page/accuracy). A forced mate counts as 100% or 0%.

   ```
   win% = 100 / (1 + e^(-0.00368208 × centipawns))
   ```

4. **Labels.** A move's cost is the player's winning chance before it minus their chance after it. Losing 5, 10 or 15 percentage points makes it an inaccuracy, a mistake or a blunder. The engine's own first choice always costs 0, so search noise can't label it.
5. **Puzzles.** Each of your blunders is searched again with three times the nodes and MultiPV 5, which scores the five best moves. An answer counts if it's within 5 points of the best. If your move isn't among those five and they don't settle it, the engine checks it live. A blunder is skipped when:
   - there was only one legal move
   - the game was already lost (under 20%)
   - you were still winning easily afterwards (over 80%)
   - all five top moves were within 5 points of each other
   - the deeper search puts your move less than 10 points behind the best
6. **Leaks.** Openings, colours and time controls are compared by points per game, and game phases and time trouble by blunders per move. Each comparison needs a minimum sample, a gap that matters (at least 10 percentage points in score, or 1.4 times the blunder rate) and a one-sided z-test. Passing at about 90% confidence is marked "Early sign". A clear pattern needs about 99% and at least 20 games. Losses on time and wins that slipped away use simple count and share limits instead. Leaks are ranked by a rough estimate of the points they cost you. The rules are in [`src/analysis/leaks.ts`](src/analysis/leaks.ts).

## Limitations

- The lite engine is weaker than full Stockfish. It's far stronger than any human, but may miss very deep ideas.
- A game usually takes 30 seconds to a few minutes to analyse, depending on the device. Analysis pauses when the tab is closed.
- Only standard chess. Chess960 and other variants are left out.
- Time trouble needs clock data, and daily games are left out of it.
- Data lives in one browser. Use **Settings → Save a backup** to move it or keep it safe.
- Chess.com imports look back through at most 24 months that have games in them.
- "The endgame" and "time trouble" are simple definitions: six or fewer pieces besides kings and pawns, and under a tenth of your starting time (or 10 seconds).

## Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests, including some with the real engine |
| `npm run test:e2e` | Full journeys in a real browser, at desktop and phone sizes |
| `npm run build` | Production build in `dist/` |
| `npm run licenses` | Checks that every shipped dependency is GPL-compatible |

```
src/import     Lichess, Chess.com and PGN
src/engine     Stockfish worker, search queue, background analysis
src/analysis   Winning chance, labels, puzzles, spaced repetition, leaks (no UI)
src/storage    IndexedDB, backup, PGN export
src/state      Settings, routing, practice sessions
src/ui         Screens and components
```

To put your own copy online, fork this repository and import it at [Netlify](https://app.netlify.com/start). The settings are in [`netlify.toml`](netlify.toml). Netlify then runs the unit tests and publishes every push to `main`, while GitHub Actions runs the full test suite. The build is a plain static folder, so any other static host works too.

## Credits

- [Stockfish](https://stockfishchess.org) and [Stockfish.js](https://github.com/nmrugg/stockfish.js) (GPL-3.0)
- [Chessground](https://github.com/lichess-org/chessground) (GPL-3.0-or-later), with pieces by Colin M.L. Burnett (GPL-2.0-or-later)
- [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause), [React](https://react.dev) (MIT), [idb](https://github.com/jakearchibald/idb) (ISC)
- Opening names from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0)
- Demo games from the [Lichess open database](https://database.lichess.org) (CC0), with players' names removed
- Fonts: [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) and [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) (SIL OFL 1.1)

Sounds are generated by the app. Blunder Board isn't connected with Lichess or Chess.com.

## Licence

[GPL-3.0-or-later](LICENSE). You can use, change and share it, as long as you pass on the same freedoms and the source.

See [CONTRIBUTING.md](CONTRIBUTING.md) to help out.
