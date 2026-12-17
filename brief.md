# Collaborative whiteboard project brief

Dec 17, 2026 · @faiz

## Overview

A small real-time collaborative whiteboard, in the spirit of Excalidraw or tldraw, built as a portfolio project. The goal is to go deep on one hard problem: conflict-free multi-user editing, persistence and offline sync. Feature breadth is not the goal.

- Feasibility: high with React + FastAPI; a working two-tab sync demo is realistic in about 2 weeks, a polished version in 6–8 weeks part-time.
- Portfolio angle: make the distributed-systems work visible (convergence tests, conflict debugging, time-travel), not just the drawing tools.

## Stack

React, FastAPI core + important/required libraries and tools

## Hosting

Decision: the no-credit-card setup, all free tiers, everything in Docker so switching hosts later is a config change.

| Piece | Host | Constraint to design around |
| --- | --- | --- |
| Frontend | Cloudflare Pages | None meaningful |
| FastAPI + pycrdt | Render free web service | Spins down after 15 min with no HTTP or WebSocket traffic; about 1 min to wake; ephemeral filesystem |
| Postgres | Neon free | 1 GB storage per project; scales to zero after 5 min, resumes quickly |
| Redis | None in production | Upstash free is 500K commands/month; demo multi-instance locally with Docker Compose instead |

Implications: single server instance, all state in Neon (never local disk), a “waking up the server” screen, and a WebSocket heartbeat while a board is open. Skip Render’s own free Postgres (30-day expiry).

Considered and set aside: Fly.io free plan ($5/month credit, always on, card likely required), Oracle Always Free (card hold, ops burden), Koyeb (card required, uncertain future).

## Feature scope

Benchmark: the shared core of Excalidraw, tldraw, FigJam and Miro, trimmed to what fits one free instance.

**Must have**

- Tools: rectangle, ellipse, arrow, freehand, text, sticky note
- Select, multi-select, move, resize, delete, basic styling
- Zoom/pan, undo/redo
- Live cursors, selection presence, share link
- Persistence to Neon; offline edits merge on reconnect
- PNG/SVG export

**Differentiators (pick one or two)**

- Arrows that stay bound to shapes under concurrent edits
- Version history / time-travel from the Yjs update log
- Follow a user’s viewport
- Conflict-lab debug panel: simulated clients, injected latency, convergence shown live

**Deferred**

- Image uploads (needs object storage, e.g. Cloudflare R2 later)
- Comments, teams/permissions, templates, presentations, AI generation

## Risks and open questions

The main risk is JS Yjs and Python pycrdt interoperability; a week-1 spike with a convergence test should settle it.

**Risks**

- Protocol mismatch between yjs and pycrdt versions (pin versions, integration test early)
- Canvas performance and “smooth feel” (dirty-region redraws, throttled cursors at \~30 Hz)
- Free-tier limits: cold starts, Neon 1 GB cap, terms changing

**Open questions to fill in**

- [ ] Use Yjs as-is, or hand-write one CRDT (e.g. LWW map with Lamport clocks) for comparison?
- [ ] CRDT data model: shapes as Y.Map of Y.Maps? How to handle z-order, deletes during edits, bound arrows?
- [ ] Snapshot compaction policy: every N updates, or by size/time?
- [ ] Auth: anonymous share links only, or accounts?
- [ ] Which one or two differentiators to build?
- [ ] Evals and metrics: what does the convergence/load test measure, and what goes in the README results table?
- [ ] Timeline: is 6–8 weeks part-time realistic for the chosen scope?

Rough phasing discussed: weeks 1–2 sync spike, 3–4 tools and undo, 5 presence and auth, 6 persistence and offline, 7–8 Redis demo, tests, deploy, README.
