# 01: Monorepo scaffold and CI skeleton

**What to build:** Turn the empty repository into a monorepo with a backend app and a frontend app side by side, so every later ticket has somewhere to land. The existing Python package becomes the backend (FastAPI, uvicorn, pycrdt, psycopg 3, Alembic with raw-SQL migrations, pytest). The frontend is a Vite + React + TypeScript app (Vitest, Playwright). One Docker Compose command starts the frontend, the backend and a Postgres database locally. CI runs lint, type checks and the (initially trivial) test suites for both apps on every push. This is groundwork, not a user-visible feature.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Backend and frontend each have their own Dockerfile and build cleanly (CI `docker` job)
- [x] One Docker Compose command brings up frontend, backend and Postgres, and the frontend can reach the backend's health endpoint (CI validates the Compose file with `docker compose config`). Checked 2026-12-20 on Docker Desktop 29.9.3: `docker compose up --build -d` started all three services (postgres healthy); `curl http://localhost:8000/api/health` returned `{"status":"ok"}`; `docker compose logs backend` showed Alembic upgrading to `0002_boards` before uvicorn started; the frontend at http://localhost:5173 showed "Backend healthy", and Create Board sent `POST /api/boards` (201) and opened a Board showing "Connected"; `docker compose down -v` removed the stack and its volume. Fix made on the way: `backend/Dockerfile` now converts the entrypoint to LF, because a Windows checkout with `core.autocrlf=true` has CRLF line endings that `sh` rejects.
- [x] The backend applies its (empty) Alembic migrations against Postgres on startup or via a documented command
- [x] CI runs lint, type checks, Vitest and pytest for both apps on every push and passes
- [x] The existing authorship workflow is untouched and still runs
- [x] The yjs, y-protocols and pycrdt versions are pinned exactly

## Comments

Implementation note (builder, ticket 01):

- Python project moved to `backend/` (package `sketchly` in `backend/src/sketchly`). Python `>=3.15`. Deps: fastapi, uvicorn[standard], pycrdt==0.14.13, `psycopg[binary,pool]` (binary wheels exist for 3.15, so no system libpq needed), alembic. Dev: pytest, pytest-asyncio, httpx, ruff, mypy. No ORM; SQLAlchemy only as Alembic's runner.
- `sketchly.app:app` serves `GET /api/health` -> `{"status": "ok"}` with CORS from `CORS_ORIGINS`. `DATABASE_URL` and `CORS_ORIGINS` env vars, with the defaults from the ticket. The `sketchly` console script runs uvicorn (`sketchly.cli:main`).
- Alembic in `backend/alembic/` (env.py reads `DATABASE_URL`, rewrites to `postgresql+psycopg://`). Single empty baseline `0001_baseline`. Run with `uv run alembic upgrade head`. `backend/docker-entrypoint.sh` runs migrations, then uvicorn.
- Tests: `tests/conftest.py` provides `throwaway_database` (creates a uniquely named DB via `TEST_DATABASE_URL`, drops it afterwards) and `migrated_database` (adds `alembic upgrade head`) for later tickets.
- Frontend in `frontend/`: Vite + React + TS, exact pins for yjs, y-protocols, y-indexeddb, perfect-freehand, fractional-indexing, @playwright/test 1.63.0. TypeScript pinned to 5.9.3 because typescript-eslint 8.76 supports `<6.1`. Home page shows "Sketchly" and the backend health status. Playwright `webServer` starts Vite and uvicorn; the smoke test passes locally.
- Dockerfiles for backend and frontend (nginx serves the build; `VITE_API_URL` is a build arg). Root `docker-compose.yml` runs postgres:16, backend and frontend.
- `.github/workflows/ci.yml`: backend, frontend and e2e jobs. `authorship.yml` untouched.
- Not verified here: Docker builds and the compose stack (no Docker daemon in this environment), and the CI workflow on GitHub. Those criteria stay unticked.
