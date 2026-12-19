# 21: Deploy to the free hosting tiers

**What to build:** Deploy early so free-tier surprises surface first. The backend runs on a free Render web service built from its Dockerfile, the frontend on Cloudflare Pages, and Postgres on Neon free. Migrations run on deploy. Both deploy automatically from main. Secrets and database credentials live in each host's settings, never in the repository.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] The deployed frontend can create a Board and two browsers can draw on it together (2026-12-19 on https://sketchly-live.pages.dev: Board created in 3.4 s, one browser drew a rectangle, another an ellipse, both saw both and each other's cursors, no console errors)
- [ ] Render deploys the backend from its Dockerfile on every push to main; Cloudflare Pages deploys the frontend (both are live and set to deploy from main: Render from the `render.yaml` Blueprint with `autoDeploy`, Pages project `sketchly-live` with production deployments on and previews off. The first deploys were started by hand; tick this once a merge to main has deployed both on its own). Pages confirmed 2026-12-19: merging faizanazam1/Sketchly#4 (`3b5480d`) started production deployment `dc872d2b` on its own, which succeeded; the live site then served the new build. Render still to confirm in its dashboard (Events) for the same commit
- [x] Migrations run against Neon on deploy (the deployed API creates and stores Boards in Neon, which needs the migrated tables; the entrypoint runs `alembic upgrade head` before uvicorn)
- [x] No credentials are committed; required settings are documented in the README
- [x] The Board survives a Render restart (state comes from Neon) (2026-12-19: after the service slept for 20 minutes and cold-started, a fresh browser with no local copy loaded the test Board's rectangle and ellipse)

## Comments

Implementation note (builder, ticket 21):

- `render.yaml` at the repo root: one free Docker web service (`dockerContext ./backend`, `dockerfilePath ./backend/Dockerfile`), `healthCheckPath /api/health`, `branch: main`, `autoDeploy: true`. `DATABASE_URL` and `CORS_ORIGINS` are `sync: false` (set in the dashboard). The code reads no threshold environment variables yet, so none are declared.
- `sketchly.config.sqlalchemy_url` converts `postgres://` and `postgresql://` to the psycopg SQLAlchemy driver and keeps the query string (Neon's `sslmode=require`). Alembic (`alembic/env.py`) and the test fixture use it. Covered by `backend/tests/test_config.py`. Migrations were run end to end against a throwaway database with a `postgres://...?sslmode=prefer` URL.
- The backend already binds `0.0.0.0:$PORT` (`docker-entrypoint.sh` and `sketchly.cli`). No change needed.
- The frontend already derives the WebSocket URL from `VITE_API_URL` (`webSocketUrl` in `frontend/src/api.ts`: http to ws, https to wss). Added `frontend/src/api.test.ts` to pin this.
- `frontend/public/_redirects` (`/* /index.html 200`) is copied into `dist` by `npm run build`.
- CI: appended a `docker` job that builds both Dockerfiles and runs `docker compose config --quiet`. Not run locally: no Docker daemon in the sandbox.
- README: "Deploying" section with the Neon, Render, Cloudflare Pages order and free-tier notes.

