# 21: Deploy to the free hosting tiers

**What to build:** Deploy early so free-tier surprises surface first. The backend runs on a free Render web service built from its Dockerfile, the frontend on Cloudflare Pages, and Postgres on Neon free. Migrations run on deploy. Both deploy automatically from main. Secrets and database credentials live in each host's settings, never in the repository.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] The deployed frontend can create a Board and two browsers can draw on it together
- [ ] Render deploys the backend from its Dockerfile on every push to main; Cloudflare Pages deploys the frontend
- [ ] Migrations run against Neon on deploy
- [ ] No credentials are committed; required settings are documented in the README
- [ ] The Board survives a Render restart (state comes from Neon)
