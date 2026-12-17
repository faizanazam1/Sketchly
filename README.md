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

Environment variables: `DATABASE_URL`, `CORS_ORIGINS` (comma separated, default `http://localhost:5173`), `PORT` (for `sketchly`, default 8000), `TEST_DATABASE_URL` (admin URL used to create throwaway test databases).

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
