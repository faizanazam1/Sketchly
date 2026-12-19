# Sketchly

Sketchly is a small real-time collaborative whiteboard. A **Board** is opened from a secret link, and a few **Participants** draw on it at once, online or offline, and always end up looking at the same drawing. Its aim is to explore how far a whiteboard can go on a Yjs CRDT, a Python server and Postgres, with no accounts. The project has three parts: a React canvas, a FastAPI server that holds a live copy of each open Board, and a simulated network that lets the sync rules be tested without a real network.

This repository is also where the claims are checked. The [Results](#results) table lists what the scripts measured, with dates and the commands that reproduce them.

## The hard problem

- **Convergence.** Several copies of a Board are edited at the same time, with messages that can be delayed, dropped, duplicated or reordered. Every copy must end up with the same Shapes and the same stacking order. Deleting a Shape must not let a concurrent edit bring it back. Undo must touch only the undoing Participant's own Commits. These rules are checked with generated tests on a simulated network (see [Running the tests](#running-the-tests)).
- **Offline work.** A Participant can keep drawing without a connection. Each Board has a local copy in IndexedDB, so a reload while offline still shows the Board, and the edits merge when the connection comes back.
- **Persistence.** The server keeps one live copy of each open Board, saves each Commit to a Postgres update log, and periodically compacts the log into a snapshot. When the last Participant leaves, the Board is saved and compacted, so a later join reloads the same state from Postgres.

## Vocabulary

The terms below are used in code, UI text and tests. The full list, with the terms to avoid, is in [GLOSSARY.md](GLOSSARY.md).

- **Board**: the drawing surface that a link opens.
- **Edit link**, **View link**, **Owner link**: the three secret links a Board is created with.
- **Participant**: one open Board in one browser tab.
- **Shape**: anything drawn on a Board.
- **Commit**: a finished change, shared with every Participant and one undo step for its author.
- **Preview**: what others see of an action still in progress. Previews are not yet built (ticket 10).
- **Presence**: the live, never-saved state each Participant shares: cursor, name, selection.
- **Conflict lab**: a debug view that runs simulated Participants over a simulated network (route `/lab`).

## Architecture

- **Frontend** (`frontend/`): Vite, React and TypeScript. `src/board/BoardModel.ts` is the only code that touches the Yjs document. The canvas is a hand-written Canvas 2D renderer (`src/canvas/`). `src/sync/` holds the WebSocket provider, the local IndexedDB copy and the simulated network.
- **Backend** (`backend/`): Python 3.15, FastAPI and uvicorn. pycrdt holds the live Y document per open Board (`src/sketchly/live.py`), and the WebSocket endpoint `/api/ws` speaks the y-protocols sync and awareness messages (`src/sketchly/ws.py`). Postgres is accessed with psycopg and plain SQL. Migrations are raw SQL under Alembic.
- **Links and secrets**: there are no accounts. The server stores only SHA-256 hashes of the link secrets, and the secret sits in the URL fragment, so it never reaches a server log.

Read these for the details:

- [docs/implementation.md](docs/implementation.md): the WebSocket protocol, the database schema and the module layout, as built.
- Architecture decisions in [docs/adr/](docs/adr/):
  - [0001](docs/adr/0001-own-canvas-renderer.md): own Canvas 2D renderer instead of a canvas library.
  - [0002](docs/adr/0002-single-server-instance.md): one server process, no Redis or horizontal scaling.
  - [0003](docs/adr/0003-server-holds-live-board-copy.md): the server holds a live copy of each open Board.
  - [0004](docs/adr/0004-commit-on-release.md): in-progress actions travel as Presence; Boards change only on Commit.
  - [0005](docs/adr/0005-secret-links-instead-of-accounts.md): secret links instead of accounts.
  - [0006](docs/adr/0006-remove-by-browser-id.md): removing a Participant keeps out a browser, not a person.
- [GLOSSARY.md](GLOSSARY.md): the domain language.
- `.scratch/sketchly-whiteboard/spec.md`: the full specification, including the testing decisions.

## Features

Built and working:

- Create a Board from the home page. The Board opens with its Edit link in the address bar; the View and Owner links are created with it too.
- Tools, with keyboard shortcuts: select and move (`V`), rectangle (`R`), ellipse (`O`), freehand stroke (`P`), text (`T`), sticky note (`S`), arrow (`A`).
- Arrows can be bound to Shapes, so they follow the Shape when it moves or resizes.
- Select, marquee, multi-select, resize, delete, undo and redo (`Ctrl+Z`, `Ctrl+Y` or `Ctrl+Shift+Z`). Each Commit is one undo step.
- Styling (stroke and fill colour, stroke width, font size, sticky colour) and stacking order (bring to front, send to back).
- Zoom and pan: Ctrl+wheel or pinch to zoom, wheel, Space+drag or middle drag to pan. Touch and pen work too.
- Presence: each Participant's cursor, name, selection and the list of people on the Board.
- Export the selection or the whole Board as PNG (1x or 2x) or SVG.
- Offline use: the Board is kept in IndexedDB and opens without a connection. A connection banner shows `connected`, `connecting` or `offline`.
- Persistence: Commits are saved to Postgres in batches, and the Board is compacted when its last Participant leaves.

- Live previews of in-progress strokes and drags for other Participants.
- View links: Viewers see the Board live, with presence, but cannot edit.
- Limits: each Board has a size limit (read-only for everyone once reached) and a Participant limit.
- Owner menu: lock and unlock the Board, replace the Edit or View link, set a link to expire (never, 1, 7 or 30 days), and delete the Board.
- Refused changes: when the server refuses a tab's changes (locked, over the limit, link replaced or expired), the tab shows why and offers "Download my version" as PNG or SVG before discarding them. Refused changes never come back.

Live at **https://sketchly-live.pages.dev** (frontend on Cloudflare Pages, API on a free Render service, Postgres on Neon). After 15 minutes without traffic the API sleeps, so the first visit can take about half a minute; see [Deploying](#deploying).

## Conflict lab

Open http://localhost:5173/lab (linked from the home page). It runs several simulated Participants, each with its own Board copy and toolbar, over a simulated network with settable delay, loss, duplication, reordering and disconnects. It needs no server and no Board: its random edits and network conditions are fixed by a seed (Shape IDs aside), so a run can be replayed. The lab is the quickest way to see the convergence rules working by eye. The same simulated network backs the generated tests in `frontend/src/board/convergence.test.ts`.

## Local setup with Docker Compose

Requires Docker with Compose.

```sh
docker compose up --build
```

Then open http://localhost:5173. The backend health endpoint is at http://localhost:8000/api/health. The backend applies migrations (`alembic upgrade head`) before it starts serving. The compose file starts Postgres 16 with the data in a named volume (`pgdata`).

## Local setup without Docker

You need Postgres 16 running locally, plus `uv` (Python), Node 22 and npm. The default connection is `postgresql://postgres:postgres@localhost:5432/sketchly`.

### Backend

```sh
cd backend
uv sync
uv run alembic upgrade head        # apply migrations to DATABASE_URL
uv run uvicorn sketchly.app:app --reload   # or: uv run sketchly
```

Environment variables: `DATABASE_URL`, `CORS_ORIGINS` (comma separated, default `http://localhost:5173`), `PORT` (for `sketchly`, default 8000), `FLUSH_INTERVAL_SECONDS` (how often batched Commits are written, default 1), `COMPACTION_THRESHOLD` (log entries before the Board is compacted in place, default 500), and `TEST_DATABASE_URL` (admin URL used to create throwaway test databases). Limits (see `docs/implementation.md`): `MAX_BOARD_BYTES` (default 40 MB), `MAX_PARTICIPANTS` (default 10), `DB_SIZE_LIMIT_BYTES` (default 800 MB), `DB_SIZE_CACHE_SECONDS` (default 30). Links: `EXPIRY_CHECK_SECONDS` (how often live sessions are checked for expired links, default 60).

### Frontend

```sh
cd frontend
npm ci
npm run dev          # http://localhost:5173, talks to VITE_API_URL (default http://localhost:8000)
```

## Running the tests

Backend (needs Postgres; `TEST_DATABASE_URL` defaults to the local `postgres` database):

```sh
cd backend
uv run ruff check && uv run ruff format --check && uv run mypy
uv run pytest
```

Frontend:

```sh
cd frontend
npm run lint
npm run typecheck
npm test             # Vitest: Board model, simulated network, generated convergence properties, lab
npm run test:server  # Node clients against a real backend and a throwaway Postgres database
npm run e2e          # Playwright: two browser contexts; starts the backend and frontend itself
```

The first Playwright run needs browsers: `npx playwright install chromium` (CI installs them with `--with-deps`).

The convergence properties run 1,000 generated scenarios by default. Set `CONVERGENCE_RUNS=10000` for more, and replay a failure with the `CONVERGENCE_SEED` and `CONVERGENCE_PATH` values that Vitest prints.

The tests exercise three seams: the Board model on the simulated network, the server's public surface, and the browser. Nothing is tested below those seams.

## Measurements

The scripts in `frontend/scripts/` measure the claims in the Results table. Each one prints a markdown row and writes JSON to `frontend/scripts/results/<name>-<date>.json`. Local runs start their own server and throwaway database, so they need Postgres (`TEST_DATABASE_URL`) and `uv`. Set `SKETCHLY_API_URL` to measure a deployed service instead.

```sh
cd frontend
npm run measure:convergence                       # generated convergence and isolation properties
npm run measure:sync                              # sync delay between two copies
npm run measure:storage                           # stored bytes per 1,000 Shapes (local only: reads Postgres)
npm run measure:coldstart                         # cold start of the deployed API, or a local smoke test
SKETCHLY_API_URL=https://<your-api> npm run measure:sync
SKETCHLY_API_URL=https://<your-api> npm run measure:coldstart   # only after 15+ minutes idle
```

## Results

Numbers come from the scripts above on the date shown. Deployed rows were measured from a cloud machine in the US against the free Render service and the Neon database.

| Measurement | Target | Date | Result | Reproduce |
|---|---|---|---|---|
| Convergence: generated scenarios with 2 to 5 Participants, random Commits, undo, delays, drops, duplicates, reordering and disconnects | local (in process, simulated network) | 2026-12-17 | 10,000 runs of the convergence property: 0 failures (peers: 2 in 7,407 runs, 3 in 849, 4 in 947, 5 in 797). 10,000 runs of the undo-isolation property: 0 failures. 9.1 s wall time in total | `npm run measure:convergence` |
| Sync delay, 500 Commits paced 10 ms apart, A to B | local (loopback, same process, one clock) | 2026-12-17 | median 1.1 ms, p95 2.2 ms, max 13.9 ms; 500 of 500 observed | `npm run measure:sync` |
| Sync delay, same workload | deployed (Render free, two WebSocket clients on one machine) | 2026-12-19 | median 63.8 ms, p95 65.1 ms, max 67.4 ms; 500 of 500 observed | `SKETCHLY_API_URL=https://<your-api> npm run measure:sync` |
| Stored bytes per 1,000 rectangles, before and after compaction | local (Postgres 16) | 2026-12-17 | before: 258,613 bytes (1,000 log rows); after: 248,636 bytes (snapshot only), 3.9% smaller | `npm run measure:storage` |
| Stored bytes per 1,000 freehand strokes of 40 points | local (Postgres 16) | 2026-12-17 | before: 1,262,731 bytes; after: 1,252,753 bytes, 0.8% smaller | `npm run measure:storage` |
| Stored bytes per 1,000 Shapes, edit-heavy (each Shape moved three times and each move undone: 7,000 Commits) | local (Postgres 16) | 2026-12-17 | before: 670,132 bytes (7,000 log rows); after: 485,993 bytes, 27.5% smaller | `npm run measure:storage` |
| Cold start: time from first request to first 200 from `/api/health` | deployed Render free service, after 20 minutes idle | 2026-12-19 | 26.3 s (Render held the first request open while the service woke, then answered 200) | `SKETCHLY_API_URL=https://<your-api> npm run measure:coldstart` (only after 15+ minutes idle) |
| Local process start: spawning uvicorn to its first 200 (smoke test only, not a cold start) | local | 2026-12-17 | 438 ms | `npm run measure:coldstart` |

What the numbers mean:

- Sync delay is measured from `createShape` on one copy to the moment the other copy's model lists the Shape. Both copies run in one process, so the local figure has no real network in it. The deployed figure will include the network and the server, and is the one to quote for users.
- Storage per 1,000 Shapes is the size of the Board's update-log rows plus its snapshot. "After" is the snapshot once the last Participant has left. Simple Shapes barely shrink, because each Commit is already a small encoded update. Compaction pays off when the history is full of edits and undos.
- Cold-start figures count only the first request. Render's free tier sleeps after about 15 minutes without traffic, and the app shows its waking-up screen while it waits.

## Deploying

Production runs on three free tiers: Postgres on Neon, the API on Render (built from `backend/Dockerfile` by the `render.yaml` Blueprint), and the frontend on Cloudflare Pages. Pushes to `main` deploy automatically. No credentials live in the repository; you enter them in each provider's dashboard.

Do these in order, because each step needs a value from the previous one.

1. **Neon.** Create a project and copy the **pooled** connection string. It must end with `sslmode=require`, for example `postgres://user:password@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`. Both `postgres://` and `postgresql://` work. Migrations run against it on every backend deploy.
2. **Render.** New > Blueprint > connect this repository. It creates the `sketchly-backend` web service (free plan, Docker runtime, health check `/api/health`). Then open its Environment tab and set:
   - `DATABASE_URL`: the Neon string from step 1.
   - `CORS_ORIGINS`: any placeholder for now, such as `http://localhost:5173`. You will replace it in step 4.
   
   Note the service URL shown at the top, such as `https://sketchly-backend.onrender.com`. The service name, and so the URL, may differ if the name is taken.
3. **Cloudflare Pages.** Create a Pages project and connect this repository with these build settings:
   - Framework preset: None
   - Root directory: `frontend`
   - Build command: `npm ci && npm run build`
   - Build output directory: `dist`
   - Environment variable `VITE_API_URL`: the Render URL from step 2, for example `https://sketchly-backend.onrender.com`.

   The WebSocket address is derived from this URL (`https` becomes `wss`). `frontend/public/_redirects` makes any deep link (every path other than `/`) load the single-page app.
4. **Back to Render.** Set `CORS_ORIGINS` to the Pages URL from step 3, for example `https://sketchly.pages.dev`. Use the exact origin with no trailing slash. A comma-separated list is allowed if you also keep a preview domain.

Free-tier behaviour to expect:

- **Render free services sleep after about 15 minutes without traffic.** The next request takes tens of seconds to wake the service. The app shows its "waking up the server" screen while it waits. Boards open from the browser's local copy are usable straight away.
- **Neon free scales compute to zero when idle** and wakes on the next query, which adds a short delay. Data is kept.
- Free-tier limits and storage quotas change over time. Check each provider's current terms.
