# 01: Monorepo scaffold and CI skeleton

**What to build:** Turn the empty repository into a monorepo with a backend app and a frontend app side by side, so every later ticket has somewhere to land. The existing Python package becomes the backend (FastAPI, uvicorn, pycrdt, psycopg 3, Alembic with raw-SQL migrations, pytest). The frontend is a Vite + React + TypeScript app (Vitest, Playwright). One Docker Compose command starts the frontend, the backend and a Postgres database locally. CI runs lint, type checks and the (initially trivial) test suites for both apps on every push. This is groundwork, not a user-visible feature.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Backend and frontend each have their own Dockerfile and build cleanly
- [ ] One Docker Compose command brings up frontend, backend and Postgres, and the frontend can reach the backend's health endpoint
- [ ] The backend applies its (empty) Alembic migrations against Postgres on startup or via a documented command
- [ ] CI runs lint, type checks, Vitest and pytest for both apps on every push and passes
- [ ] The existing authorship workflow is untouched and still runs
- [ ] The yjs, y-protocols and pycrdt versions are pinned exactly
