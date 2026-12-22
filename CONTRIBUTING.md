# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug

Say what you did, what you expected and what happened, plus your browser and device. If it involves a particular game, include its PGN.

## Making a change

1. Run `npm install`, then `npm run dev`.
2. Keep the parts separate. Files in `src/analysis` are plain functions that know nothing about the page, storage or the engine's process.
3. Add or update a test for any change in behaviour.
4. Before opening a pull request, run:

   ```sh
   npm run typecheck
   npm test
   npm run test:e2e
   npm run licenses
   ```

   The browser tests use your installed Chrome. For Edge, set `BROWSER_CHANNEL=msedge`.

## House rules

- **Privacy:** nothing leaves the browser except requests to the Lichess and Chess.com public APIs. No analytics, no remote fonts.
- **Honesty:** the Leak Finder never draws strong conclusions from small samples. If you change its rules in `src/analysis/leaks.ts`, explain why.
- **Plain English:** write for someone who learned chess last month.
- **Accessibility:** everything works by keyboard, and colour is never the only signal.
- **Licences:** the project is GPL-3.0-or-later. New dependencies and artwork must be compatible, and credited in the README and Settings.
- **Branding:** don't use Lichess or Chess.com logos, sounds, colours or move icons.

By contributing you agree to license your work under GPL-3.0-or-later.
