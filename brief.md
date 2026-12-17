# Collaborative whiteboard project brief

> **Historical reference only.** This brief was the starting point for the first design session and is kept for the record. It is not maintained and must not be used as a source of requirements. The living sources are `GLOSSARY.md` and `docs/adr/`.

Dec 17, 2026 · @faiz

## Overview

A small real-time collaborative whiteboard, in the spirit of Excalidraw or tldraw, built as a hobby and portfolio project. It goes deep on one hard problem: conflict-free multi-user editing, persistence and offline sync. Feature breadth is not the goal, and there are no time constraints.

- Scale: never more than 4–5 people online at once.
- Portfolio angle: make the distributed-systems work visible (convergence tests, the Conflict lab, measured results), not just the drawing tools.

## Stack

- **Frontend:** React, Vite, TypeScript. Sync with `yjs`, `y-websocket` (server connection) and `y-indexeddb` (local copy). Hand-written Canvas 2D renderer with `perfect-freehand` and `fractional-indexing`. React only for toolbar and panels. No tldraw, Excalidraw, Konva or Fabric (ADR 0001).
- **Backend:** FastAPI, uvicorn, pycrdt. psycopg 3 (async, pooled) with plain SQL; raw-SQL Alembic migrations; no ORM.
- **Tests:** Vitest and fast-check, pytest, Playwright, and a cross-language test running Node Yjs clients against the real pycrdt server.
- **Repo:** monorepo with `frontend/` and `backend/`, each with its own Dockerfile, plus a root `docker-compose.yml`.

## Hosting

The no-credit-card setup: all free tiers, everything in Docker so switching hosts later is a config change.

| Piece | Host | Constraint to design around |
| --- | --- | --- |
| Frontend | Cloudflare Pages | None meaningful |
| FastAPI + pycrdt | Render free web service | Spins down after 15 min without HTTP or WebSocket traffic; about 1 min to wake; ephemeral filesystem |
| Postgres | Neon free | 1 GB storage per project; scales to zero after 5 min, resumes quickly |
| Redis | None, anywhere | Not used, not even as a local demo (ADR 0002) |

Implications: a single server process holding open Boards in memory, all durable state in Neon (never local disk), a WebSocket heartbeat while a Board is open, and no Render Postgres (30-day expiry).

CI: GitHub Actions runs lint, type checks, frontend tests, pytest, the cross-language convergence test against a throwaway Postgres, and the Playwright two-tab test on every push. Cloudflare Pages and Render deploy automatically from `main`.

## Sync and persistence

- Yjs only; no hand-written CRDT.
- The server holds a live pycrdt copy of each open Board, loaded from Neon on first connect and dropped when the last Participant leaves (ADR 0003).
- Own FastAPI WebSocket endpoint speaking the standard y-websocket protocol using pycrdt's sync and awareness helpers. The link secret goes in the first message, not the URL.
- Changes are appended to Neon about once a second; connected browsers are the backup if the server dies before writing.
- Compaction: when more than ~500 changes have built up, and when the last Participant leaves, write one snapshot and delete the old log in the same transaction. Version history is not built, so nothing needs the old log.
- The server checks *who* sends a change (rejects Viewers, enforces the size cap), not *what* is in it; the renderer skips malformed Shapes.

## Board data model

- Shapes keyed by ID, one stored value per property so concurrent edits to different properties both survive. Point lists are a single value, never edited after creation.
- Stacking order: a fractional-index key on each Shape; ties broken by Shape ID.
- Text in text Shapes and sticky notes merges character by character.
- In-progress drags, resizes and strokes travel as Previews in Presence; the Board changes only on Commit, at pointer release. Typing commits per keystroke (ADR 0004).
- Delete wins over a concurrent edit; undo never brings back a Shape someone else deleted.
- Anyone with edit rights can edit any Shape. Undo covers only your own Commits.
- Bound arrows: each bound end stores the target Shape ID, a relative attach point (0–1 of width and height) and its last absolute position. Geometry is computed at draw time. If the target is gone, the end falls back to its last position and shows as unattached, cleaned up on the arrow's next edit.

## Access and ownership

- No accounts. Each Board has three independent secrets: Edit link, View link and Owner link (ADR 0005). The Owner link is kept in the creating browser and shown once to bookmark.
- The Owner can delete the Board at any time, lock and unlock it, replace the Edit or View link, and set an expiry on each (never, 1, 7 or 30 days). Expired or replaced links are refused on connect, and anyone connected through one is disconnected.
- A Locked Board is read-only for everyone, the Owner included. Presence and export keep working.
- Viewers are visible in Presence with a "viewing" badge.
- A Participant is one open tab. The same name may appear twice; tabs are not grouped.
- Limits: 10 Participants per Board (an 11th sees "This Board is full"); 40 MB of compacted data per Board; new Board creation pauses once the database passes ~800 MB. Boards otherwise never expire.

## Offline and cold starts

- The browser keeps a local copy of each Board it has opened, so offline edits survive a reload and merge on reconnect.
- If a local copy exists, the Board opens instantly with a "connecting…" banner while the server wakes. Without one, show a full-screen "waking up the server" page.
- If the server refuses offline changes (Board locked, link replaced or expired, Board deleted), show a notice, offer "Download my version" as PNG or SVG, then reset to the server's copy. For a deleted Board, remove the local copy.

## Feature scope

**Must have**

- Tools: rectangle, ellipse, arrow, freehand, text, sticky note
- Select, multi-select, move, resize, delete, basic styling
- Zoom/pan, undo/redo
- Live cursors, selection presence, Edit and View links
- Persistence to Neon; offline edits merge on reconnect
- PNG/SVG export: the selection if any, otherwise the whole Board; background on or transparent; PNG at 1× or 2×
- Owner link features: delete, lock, replace links, link expiry
- Desktop first; touch and pen work through pointer events, with pinch to zoom and pan; no mobile-specific layout

**Differentiators (chosen)**

- Bound arrows that stay attached under concurrent edits
- Conflict lab at a public `/lab` page: 2–5 simulated Participants in the browser, a simulated network with latency, drops, reordering and partitions, a "settle" button and a live convergence check. No real server involved.

**Nice to have**

- Follow a Participant's viewport
- Grouping a browser's tabs into one person in the people list

**Deferred**

- Version history / time-travel (needs garbage collection off and an unbounded update log)
- Image uploads (needs object storage, e.g. Cloudflare R2 later)
- Comments, teams/permissions, templates, presentations, AI generation
- Multi-instance servers and Redis

## Evaluation

- Property-based convergence tests (fast-check): random edits on 2–5 copies, random and duplicated delivery; assert identical state and that every arrow end points at a real Shape or shows as unattached.
- Cross-language tests: Yjs clients against the pycrdt server, checking states match byte for byte.
- README results table: convergence runs and failures; median and 95th-percentile delay from one browser's change to another's screen, locally and on Render; stored bytes per 1,000 Shapes before and after compaction; cold-start time. No high-traffic load test.

## Risks

- Protocol mismatch between yjs and pycrdt versions: pin versions and run the cross-language test in CI from the start.
- Canvas performance and smooth feel: dirty-region redraws, cursors throttled to ~30 Hz.
- Free-tier limits: cold starts, Neon's 1 GB cap, terms changing.
