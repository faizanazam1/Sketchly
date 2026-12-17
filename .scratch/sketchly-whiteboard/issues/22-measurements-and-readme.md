# 22: Measurements and README results table

**What to build:** Scripted measurements back the project's claims, and the README presents them. The scripts drive the seams already built: number of convergence runs and failures; median and 95th-percentile delay from a change in one client to its arrival in another, both locally and against the deployed service; stored bytes per 1,000 Shapes before and after compaction; and cold-start time of the sleeping Render service. The README explains the project, how to run it locally, and the results table.

**Blocked by:** 03 (Simulated network and convergence tests), 13 (Compaction and catch-up), 21 (Deploy to the free hosting tiers)

**Status:** ready-for-agent

- [ ] A script runs the convergence suite many times and reports runs and failures
- [ ] A script measures median and p95 sync delay locally and against the deployed service
- [ ] A script reports stored bytes per 1,000 Shapes before and after compaction
- [ ] Cold-start time is measured against the sleeping deployed service
- [ ] README has an overview, local setup with Docker Compose, links to the glossary and ADRs, and the results table with dates
