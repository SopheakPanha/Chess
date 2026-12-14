# Chess Coach

A Chrome extension that coaches you while you play chess on Lichess and Chess.com. It grades your moves, explains your mistakes in plain English, can show help on every turn (Off, Piece, or Move: you choose), and turns your blunders into puzzles. Stockfish runs locally in the browser, and the coach switches itself off during live games against people.

![Chess Coach side panel: game review, a puzzle from your own mistake, and stats](docs/screenshots/panel.webp)

## Setup

1. Install [Node.js](https://nodejs.org) (LTS).
2. In this folder, run:

   ```
   npm install
   npm run watch
   ```

   Leave `npm run watch` running. It builds a complete extension into `dist` and rebuilds whenever you save a file. It also copies the Stockfish engine files into `public/stockfish` automatically.
3. In Chrome, go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose this project's `dist` folder.
4. Pin the extension and click its icon to open the side panel.
5. After you change code: click the reload icon on the extension in `chrome://extensions`, then refresh the chess tab.

> `npm run dev` also works (with auto-reload), but then the extension only runs while that terminal is open. If the panel shows **CRXJS DEV MODE / Cannot connect**, the dev server isn't running: use `npm run watch` instead, then reload the extension.

## Using it

| Where you are | What the coach does |
| --- | --- |
| Game vs a bot (Lichess "Stockfish level N", Lichess BOT accounts, Chess.com Play vs Computer) | Grades every move you make, explains mistakes, offers hints, shows the eval bar |
| Analysis board | Everything, plus engine lines and a best-move arrow |
| Finished game | Grades moves as you step through; **Review this whole game** button on Lichess |
| Live game vs a person | **Nothing.** The engine does not run until the game ends |
| Site puzzles (Lichess training, Chess.com puzzles) | Hints and move grades, no eval bar. Can be turned off in settings |
| Other pages | Nothing |

**Side panel tabs**

- **Coach:** status, eval bar, last move grade and explanation, the Help switch (Off / Piece / Move), move list.
- **Review:** import your recent Lichess or Chess.com games by username, a Lichess game link, or a pasted PGN. Every move gets graded, and you can step through with the better move shown.
- **Puzzles:** every mistake and blunder from your games, served back with spaced repetition.
- **Stats:** accuracy over time, grade breakdown, and the kinds of mistakes you make most.

**Shortcuts** (change them at `chrome://extensions/shortcuts`)

- `Alt+H`: switch help between Off, Piece and Move
- `Alt+O`: show or hide the board overlay
- `Alt+S`: open the side panel

Settings (engine time, grading thresholds, overlay, puzzle help, data export) are behind the ⚙ in the panel.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run watch` | Builds a complete extension into `dist` and rebuilds on every save (recommended) |
| `npm run dev` | Dev server with auto-reload; the extension only works while it runs |
| `npm run build` | Type-checks, then makes a production build in `dist` |
| `npm test` | Runs the unit tests (grading, explanations, hints, move tracking, board readers) |
| `npm run typecheck` | Checks TypeScript types only |

## How it works

```
Chess page (content script)          Background worker            Engine page (offscreen)
  board reader  ─┐                     routes messages              Stockfish (WebAssembly)
  fair-play guard├─ positions ──────►  engine cache      ─ port ─►  UCI wrapper
  game tracker   │                     saves games/puzzles
  coach + overlay┘ ◄── analysis ─────
        │
        └── state ──► Side panel (React): Coach · Review · Puzzles · Stats
```

- `src/content/readers/`: one file per site, reads pieces from the page's HTML (no screen scanning).
- `src/shared/context.ts`: the fair-play rules for each kind of page.
- `src/shared/tracker.ts`: matches each new board to the legal move that produced it.
- `src/shared/evaluation.ts`: win-% based grading and accuracy (Lichess's formulas).
- `src/shared/patterns.ts`: hanging pieces, forks, double attacks, pins, and the explanation text.
- `src/shared/hints.ts`: the help text and board marks for Piece and Move mode.
- `src/shared/db.ts`: games and puzzles in IndexedDB (Dexie). Everything stays on your computer.
- `public/engine/`: the hidden page that hosts Stockfish (plain JS so it works in dev and production).

## If the board isn't detected

Lichess and Chess.com occasionally change their page code. If the panel says **No board found** or moves stop being tracked, the reader for that site in `src/content/readers/` needs updating. Open DevTools on the board and check the piece elements' classes.

## License

Chess Coach is released under the GPL-3.0 license (see [LICENSE](LICENSE)), because it uses the Stockfish engine, which is GPL-3.0.
