# 21: Deploy to the free hosting tiers

**What to build:** Deploy early so free-tier surprises surface first. The backend runs on a free Render web service built from its Dockerfile, the frontend on Cloudflare Pages, and Postgres on Neon free. Migrations run on deploy. Both deploy automatically from main. Secrets and database credentials live in each host's settings, never in the repository.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] The deployed frontend can create a Board and two browsers can draw on it together (needs the owner to connect Neon, Render and Cloudflare Pages; not verifiable from the repo)
- [ ] Render deploys the backend from its Dockerfile on every push to main; Cloudflare Pages deploys the frontend (config is in `render.yaml` and the README; not live until the owner connects the accounts)
- [ ] Migrations run against Neon on deploy (the entrypoint runs `alembic upgrade head`, verified against local Postgres via a `postgres://` URL with query params; not yet run against Neon)
- [x] No credentials are committed; required settings are documented in the README
- [ ] The Board survives a Render restart (state comes from Neon) (needs the deployed service; not verifiable from the repo)

## Comments

Implementation note (builder, ticket 21):

- `render.yaml` at the repo root: one free Docker web service (`dockerContext ./backend`, `dockerfilePath ./backend/Dockerfile`), `healthCheckPath /api/health`, `branch: main`, `autoDeploy: true`. `DATABASE_URL` and `CORS_ORIGINS` are `sync: false` (set in the dashboard). The code reads no threshold environment variables yet, so none are declared.
- `sketchly.config.sqlalchemy_url` converts `postgres://` and `postgresql://` to the psycopg SQLAlchemy driver and keeps the query string (Neon's `sslmode=require`). Alembic (`alembic/env.py`) and the test fixture use it. Covered by `backend/tests/test_config.py`. Migrations were run end to end against a throwaway database with a `postgres://...?sslmode=prefer` URL.
- The backend already binds `0.0.0.0:$PORT` (`docker-entrypoint.sh` and `sketchly.cli`). No change needed.
- The frontend already derives the WebSocket URL from `VITE_API_URL` (`webSocketUrl` in `frontend/src/api.ts`: http to ws, https to wss). Added `frontend/src/api.test.ts` to pin this.
- `frontend/public/_redirects` (`/* /index.html 200`) is copied into `dist` by `npm run build`.
- CI: appended a `docker` job that builds both Dockerfiles and runs `docker compose config --quiet`. Not run locally: no Docker daemon in the sandbox.
- README: "Deploying" section with the Neon, Render, Cloudflare Pages order and free-tier notes.

