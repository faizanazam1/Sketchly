# Sketchly

A real-time collaborative whiteboard: a React frontend and a FastAPI backend that syncs Yjs documents over WebSockets and stores them in Postgres.

## Repository layout

- `backend/`: Python 3.15 FastAPI app (`src/sketchly`), Alembic raw-SQL migrations (`alembic/`), pytest tests (`tests/`), Dockerfile.
- `frontend/`: Vite + React + TypeScript app, Vitest unit tests (`src/`), Playwright end-to-end tests (`e2e/`), Dockerfile.
- `docker-compose.yml`: runs Postgres, the backend and the frontend together.
- `.scratch/`: specs and implementation tickets. `docs/`: ADRs and agent docs.

## Run everything with Docker

```sh
docker compose up --build
```

Then open http://localhost:5173. The backend health endpoint is at http://localhost:8000/api/health. The backend applies migrations (`alembic upgrade head`) before it starts serving.

## Run without Docker

You need Postgres 16 running locally. The default connection is `postgresql://postgres:postgres@localhost:5432/sketchly`.

### Backend

```sh
cd backend
uv sync
uv run alembic upgrade head        # apply migrations to DATABASE_URL
uv run uvicorn sketchly.app:app --reload   # or: uv run sketchly
uv run pytest                      # needs TEST_DATABASE_URL (default: localhost postgres/postgres)
uv run ruff check && uv run ruff format --check && uv run mypy
```

Environment variables: `DATABASE_URL`, `CORS_ORIGINS` (comma separated, default `http://localhost:5173`), `PORT` (for `sketchly`, default 8000), `TEST_DATABASE_URL` (admin URL used to create throwaway test databases). Limits (see `docs/implementation.md`): `MAX_BOARD_BYTES` (default 40 MB), `MAX_PARTICIPANTS` (default 10), `DB_SIZE_LIMIT_BYTES` (default 800 MB), `DB_SIZE_CACHE_SECONDS` (default 30).

### Frontend

```sh
cd frontend
npm ci
npm run dev          # http://localhost:5173, talks to VITE_API_URL (default http://localhost:8000)
npm run lint
npm run typecheck
npm test             # Vitest
npm run e2e          # Playwright; starts the backend and the frontend itself
```

The first Playwright run needs browsers: `npx playwright install chromium` (CI installs them with `--with-deps`).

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
