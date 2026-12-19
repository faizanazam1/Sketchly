# 22: Measurements and README results table

**What to build:** Scripted measurements back the project's claims, and the README presents them. The scripts drive the seams already built: number of convergence runs and failures; median and 95th-percentile delay from a change in one client to its arrival in another, both locally and against the deployed service; stored bytes per 1,000 Shapes before and after compaction; and cold-start time of the sleeping Render service. The README explains the project, how to run it locally, and the results table.

**Blocked by:** 03 (Simulated network and convergence tests), 13 (Compaction and catch-up), 21 (Deploy to the free hosting tiers)

**Status:** done

- [x] A script runs the convergence suite many times and reports runs and failures
- [x] A script measures median and p95 sync delay locally and against the deployed service (deployed 2026-12-19: median 63.8 ms, p95 65.1 ms)
- [x] A script reports stored bytes per 1,000 Shapes before and after compaction
- [x] Cold-start time is measured against the sleeping deployed service (2026-12-19: 26.3 s after 20 minutes idle. The script first called any first 200 warm, but Render holds the request open while waking; it now counts a run as warm only when it took under 3 s)
- [x] README has an overview, local setup with Docker Compose, links to the glossary and ADRs, and the results table with dates

## Comments

Implementation note (builder for ticket 22):

- Scripts live in `frontend/scripts/` (`measure-convergence.ts`, `measure-sync.ts`, `measure-storage.ts`, `measure-coldstart.ts`, helpers in `scripts/lib/`), run with `tsx` (pinned at 4.23.16). Each prints a markdown row and writes `frontend/scripts/results/<name>-<date>.json`. Deployed runs write `sync-deployed-<date>.json` and `coldstart-deployed-<date>.json`.
- The convergence generators and runners moved out of `src/board/convergence.test.ts` into `src/board/convergenceScenario.ts`, which has no test-runner dependency and throws on a violated property. The test imports them; `npm test` still passes (163 tests).
- Local results were measured on 2026-12-17 (see README Results). Not yet measured, so their criteria are left unticked:
  - Sync delay against the deployed service. The script supports it (`SKETCHLY_API_URL`), but the service is not deployed (ticket 21 left that to the owner).
  - Cold start against the sleeping deployed service. Same reason. The local figure is labelled as a process start, not a cold start.
- Storage measurement is local only, because it reads Postgres directly.

