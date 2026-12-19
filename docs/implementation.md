# Sketchly implementation design (lead's decisions — binding for all builders)

This file is committed to the repo as `docs/implementation.md` by ticket 02. Later tickets extend it when they add
protocol messages or modules; keep it accurate.

## Links and secrets
- Secrets: 128-bit random, base64url without padding (`secrets.token_urlsafe(16)`), three per Board (edit, view, owner).
- Only `sha256(secret).hexdigest()` is stored. Secrets are never logged (no secret in any log line, URL path or query string).
- Board ID: random UUID (uuid4), stored as `uuid` in Postgres.
- Links put the secret in the URL **fragment** so it never reaches any server log: `<origin>/board#<secret>`.
  The same route opens Edit, View and Owner links; the server tells the client its role.
- `POST /api/boards` → `201 {"boardId": "...", "editSecret": "...", "viewSecret": "...", "ownerSecret": "..."}`.
  The frontend builds links from `window.location.origin`.

## WebSocket protocol — endpoint `/api/ws` (no secret, no board id in the URL)
Text frames are JSON control messages; binary frames are standard y-protocols messages
(first varuint = message type: `0` sync, `1` awareness — same framing as y-websocket).

1. Client → server, first message, text: `{"type":"auth","secret":"<secret>"}`. Nothing else may be sent before it.
2. Server → client, text: `{"type":"session","boardId":"...","role":"editor"|"viewer","owner":bool,"locked":bool,"overLimit":bool}`.
   `locked` is the Board's current flag, read after the connection joins the live Board (ticket 17).
   (`owner` true when the secret used was the Owner secret; the Owner connects as an editor.)
   On failure the server closes instead (see close codes).
3. Then both sides speak y-protocols: client sends sync step 1 (its state vector); server answers with sync step 2
   containing only what the client is missing, and also sends its own sync step 1; updates flow as sync update messages.
   Awareness messages are relayed to every other connection on the Board.
4. Server → client control messages (text):
   - `{"type":"lock","locked":bool}` — lock state changed; pushed at once to every connected tab (ticket 17)
   - `{"type":"refused","reason":"viewer"|"locked"|"too_large"}` — an update from this client was refused and NOT applied (tickets 11, 14, 17)
   - `{"type":"overLimit","overLimit":bool}` — Board size status changed (ticket 14)
   - `{"type":"disconnect","reason":"link_replaced"|"link_expired"|"deleted"|"removed"}` — sent just before closing (tickets 18, 23)
5. Heartbeat (ticket 15): client sends text `{"type":"ping"}` every 20 s; server replies `{"type":"pong"}`.

Close codes: `4400` bad/missing auth message, `4404` unknown secret / Board doesn't exist, `4409` Board full (11th Participant),
`4410` link replaced, `4411` link expired, `4412` Board deleted, `4413` removed by the Owner (ticket 23).

## Server modules (backend/src/sketchly)
- `app.py` — FastAPI app factory `create_app(settings)` + module-level `app`.
- `config.py` — settings from env (DATABASE_URL, CORS_ORIGINS, ...).
- `db.py` — psycopg AsyncConnectionPool lifecycle; plain SQL.
- `boards_repo.py` — SQL for boards / snapshots / update log.
- `live.py` — registry of live Boards: one pycrdt `Doc` per open Board + set of connections; load on first connect
  (snapshot + later log entries), drop after last disconnect (after final save).
- `ws.py` — WebSocket endpoint implementing the protocol above.
- `secrets_util.py` (or similar) — secret generation + hashing.

## Database (Alembic raw-SQL migrations)
- `boards(id uuid pk, edit_hash text unique, view_hash text unique, owner_hash text unique, edit_expires_at timestamptz null,
  view_expires_at timestamptz null, locked bool default false, size_bytes bigint default 0, created_at, updated_at)`
- `snapshots(board_id uuid pk references boards on delete cascade, state bytea, size_bytes bigint, created_at)` — at most one per Board
- `update_log(board_id uuid references boards on delete cascade, seq bigserial, update bytea, created_at, primary key (board_id, seq))`

## Frontend modules (frontend/src)
- `board/BoardModel.ts` — THE ONLY code that touches the Y.Doc's contents. Public interface (grow it per ticket, keep it deep):
  - `new BoardModel(doc?: Y.Doc)`; `readonly doc: Y.Doc` (exposed ONLY so sync providers / simulated network can exchange updates)
  - Commands (each one transaction with the model's local origin = one Commit = one undo step):
    `createShape(input) → id`, `updateShapes(ids, props)`, `transformShapes([{id,x,y,width,height}])`, `deleteShapes(ids)`,
    `bringToFront(ids)`, `sendToBack(ids)`, `setArrowEnd(...)`, text editing methods
  - `undo()`, `redo()`, `canUndo()`, `canRedo()` — Y.UndoManager scoped to the local origin only
  - Queries: `getShapes()` (stacking order), `getShape(id)`, `shapesAtPoint(p)`, `shapesInRect(r)`
  - `subscribe(listener: (changedIds: ReadonlySet<string>) => void) → unsubscribe`
  - `encodeState(): Uint8Array`, `fingerprint(): string`
  - Stored layout: `doc.getMap('shapes')`: Shape ID → Y.Map with one key per property
    (`kind, x, y, width, height, strokeColor, fillColor, strokeWidth, order`, kind-specific keys). Malformed entries are skipped by queries.
- `board/types.ts` — Shape types (plain readonly objects returned by queries).
- `sync/WebsocketProvider.ts` — thin provider over y-protocols implementing the WS protocol above; exposes status
  (`connecting|connected|offline`), session info, events for control messages; takes the secret as a constructor argument.
  Heartbeat (ticket 15): pings every 20 s once the session arrives; no message within 10 s of a ping closes the socket (code 4000) and reconnects.
  Status is `offline` while waiting to retry and `connecting` while a socket is being opened.
- `sync/localCopy.ts` — local copies (ticket 15): one IndexedDB database per Board, named `sketchly-board-<sha256(secret) hex>`.
  A localStorage registry keyed by the same hash holds the link secret, the boardId once a session has been seen, and the
  Owner secret for the creator. `has`, `open`, `setBoardId`, `recordOwnerSecret`, `getOwnerSecret`, `remove`.
- `sync/useBoardConnection.ts` — Board page bootstrap: renders from a local copy at once; without one it waits for `/api/health`
  (`health.ts` `waitForServer`) first. `sync/ConnectionBanner.tsx` shows `connected|connecting|offline`.
- `canvas/Renderer.ts` — Canvas 2D renderer reading Board model queries (+ Presence later). Camera is local.
- `tools/` — one module per tool; gestures commit once on pointer release.
- `pages/HomePage.tsx`, `pages/BoardPage.tsx`, `pages/NotFoundPage.tsx` ("This Board doesn't exist"), later `pages/LabPage.tsx`.
- `api.ts` — HTTP client (`VITE_API_URL`).

## Test seams
1. Board model + simulated network: `frontend/src/**/*.test.ts`, Vitest + fast-check (`npm test`).
2. Server public surface:
   - pytest in `backend/tests/` for HTTP-only behaviour (create Board, owner endpoints, hashes in DB, secrets absent from logs).
   - Node clients built on BoardModel + WebsocketProvider against the real server: `frontend/tests/server/*.test.ts`,
     run by `npm run test:server` (separate vitest config). Its global setup creates a throwaway Postgres DB, runs
     `uv run alembic upgrade head` in `../backend`, starts `uv run uvicorn` on a free port, and tears both down.
     Tests may restart the server process to prove state reloads from Postgres. Node 22's global WebSocket is used.
3. Browser: Playwright in `frontend/e2e/`, two browser contexts.

## Implementation status (ticket 02)

What exists after ticket 02, and where it departs from the text above:

- Migration `0002_boards` (`backend/alembic/versions/0002_boards.py`) creates `boards`, `snapshots` and `update_log`.
  The update payload column is named `"update"` (quoted, because `UPDATE` is a reserved word).
  Ticket 13 added batched log writes (flushed about once a second and on shutdown), snapshots, and compaction
  (threshold `COMPACTION_THRESHOLD`, default 500; flush interval `FLUSH_INTERVAL_SECONDS`, default 1). See `live.py`.
- `POST /api/boards` is in `backend/src/sketchly/app.py`. Hashes are `sha256(secret).hexdigest()`.
- `/api/ws` is in `backend/src/sketchly/ws.py`; the live registry is `backend/src/sketchly/live.py`.
  The server replies `pong` to `ping`. It refuses updates from Viewers with `refused` / `viewer`, which is
  ticket 11's rule brought forward because the View link is issued now.
  Awareness frames are relayed as-is. Updates are appended to the log one at a time before they are broadcast.
- Frontend: `src/board/BoardModel.ts` (the only code touching the Y.Doc), `src/sync/WebsocketProvider.ts`,
  `src/canvas/`, `src/tools/rectangleTool.ts`, `src/pages/`.
  `fingerprint()` is a non-cryptographic FNV-1a hash of `encodeState()`, used only to compare copies.
- Client sync uses `lib0` and `y-protocols/sync` directly. `lib0` is pinned exactly to 0.2.121, which satisfies the range y-protocols 1.0.7 declares.
- Test hook: `window.__sketchly = { board }` exists only in development and test builds.
- Tests:
  - `backend/tests/test_boards_http.py`: the Board response, hashes only in the DB, no secrets in logs.
  - `backend/tests/test_compaction.py`: flush, compaction and the join-during-final-save race.
  - `frontend/tests/server/`: `npm run test:server` (the global server runs with `COMPACTION_THRESHOLD=20` and `FLUSH_INTERVAL_SECONDS=0.05`). `globalSetup.ts` creates a throwaway database, migrates it,
    starts uvicorn on a free port, and tears all of it down. Tests restart the server to show reloading from Postgres.
  - `frontend/e2e/`: Playwright. The webServer recreates `sketchly_e2e`, runs `alembic upgrade head`, then serves.

## Implementation status (ticket 04)

- Board model adds `transformShapes`, `updateShapes`, `deleteShapes`, `shapesAtPoint` and `shapesInRect`.
  Deleting also writes a tombstone key `<shape id>|<random>` to the `deletions` map. Undo tracks that map with the Shapes, so undoing a delete removes its own tombstone. A Shape with any remaining tombstone is removed again after each change (untracked), which keeps it deleted on every copy.
- `fingerprint()` hashes a Yjs snapshot (state vector plus sorted delete set), so copies that have seen the same Commits have equal fingerprints however they received them.
- Tools live in `frontend/src/tools/`. `registry.ts` lists them, and each one is a `ToolDefinition` with `start(context, point, modifiers)` returning a gesture. Gestures commit once on release. `selectTool.ts` handles move, resize, marquee and shift-click. Selection is local (`tools/selection.ts`).
- `frontend/src/canvas/BoardView.ts` routes pointer events and holds the selection. `frontend/src/ui/Toolbar.tsx` holds the toolbar and its keyboard shortcuts. The test hook exposes `window.__sketchly.selectedIds()`.

## Implementation status (ticket 08)

- `canvas/Camera.ts`: the camera is local to each `BoardView`. It is never in the Board or Presence. `x, y` is the Board point at the canvas's top-left corner and `zoom` is screen pixels per Board unit (`screen = (board - origin) * zoom`). Zoom is clamped to 0.1 to 8.
- Input (`canvas/BoardView.ts`):
  - Ctrl+wheel, including a trackpad pinch (which browsers report as Ctrl+wheel), zooms about the cursor. A plain wheel pans. The wheel is not left to scroll the page.
  - Space+drag and middle-button drag pan.
  - Pointers are tracked by `pointerId`. One pointer goes to the active tool, whether mouse, pen or touch. A second pointer during a tool gesture cancels that gesture (no Commit) and switches to pinch: zoom follows the finger spread, and the midpoint pans.
  - Tools receive Board coordinates. `ToolContext.unitsPerPixel` lets a tool keep screen-sized tolerances: handle reach and hit tolerance are multiplied by it.
- Overlays (selection outline, resize handles, dashed outlines) are drawn at a constant size in CSS pixels. Shape strokes scale with the zoom.
- Redraw strategy (`BoardView.draw`, `Renderer.draw`):
  - `BoardView` keeps the painted bounds of each Shape, as last drawn. Each frame updates only the IDs that may have changed: those reported by the Board, those under the gesture now, and those under it last frame.
  - The dirty region is the union of the old and new painted bounds of those Shapes and of the old and new overlay, padded by 12 px and snapped outward to device pixels.
  - Only that rectangle is cleared and repainted. The renderer draws the Shapes that overlap it, in stacking order.
  - A camera change, a resize, or a dirty region covering more than half the canvas repaints everything. Repaints are batched per `requestAnimationFrame`.
- `BoardModel` changes (public interface otherwise unchanged):
  - `getShapes()` caches the sorted list and rebuilds it after any change to the Shapes, local or remote. Before this, `createShape` sorted the whole list for each new Shape, which made bulk creation quadratic.
  - `createShapes(inputs)` creates several Shapes as one Commit.
  - `shapesAtPoint(point, tolerance?)` takes an optional tolerance.
- Test and development hook: `window.__sketchly` also exposes `camera()`, `redrawStats()`, `resetRedrawStats()` and `repaintAll()`. Development builds only: `/board?stress=N#<secret>` fills an empty Board with N rectangles (`src/dev/stress.ts`).
- Tests:
  - `src/canvas/Camera.test.ts`: round trips, zoom about a point, clamping, panning.
  - `e2e/camera.spec.ts`: Ctrl+wheel zoom and drawing after zoom at the right Board coordinates; plain wheel, Space+drag and middle-drag pan; one tab's camera is unaffected by another's; two-finger pinch and pan (CDP touch); a second finger cancels a drawing; touch draws and selects; pen draws.
  - `e2e/perf.spec.ts`: 10,000 rectangles. It checks that a drag causes no full repaints and draws only a few Shapes, and that the incrementally repainted canvas is pixel-identical to a full repaint.
- Measured (Chromium, headless, Playwright, `e2e/perf.spec.ts`), 10,000 rectangles, one Shape dragged 200 px in 60 steps:
  - Drag repaint, after merging tickets 05 and 06: average 0.97 to 1.56 ms over six runs (max 6.3 to 10.2 ms). No full repaints. Shapes drawn per paint: 13. Before that merge (four runs): 0.70 to 1.16 ms.
  - Full repaint (middle-drag pan), after the merge: average 0.86 to 1.35 ms.
  - An earlier version rebuilt every Shape's painted bounds each frame. Its drag average was 3.67 ms (max 42 ms). The incremental bookkeeping brought that down to the figures above.
- With ticket 05 and 06 merged: `paintedBounds()` (`canvas/Renderer.ts`) pads a freehand stroke by its full `strokeSize` (perfect-freehand's outline reaches up to half of that past the points), and rectangles and ellipses by half their stroke width. The freehand draft stroke has its own bounds (`draftBounds`) and dirties its old and new region. Selection hit tolerance for every kind is scaled by `unitsPerPixel`.
- Known limit: each paint still walks all Shapes to cull them. That is cheap at 10,000 Shapes, but a spatial index would be the next step for much larger Boards.

## Implementation status (ticket 20)

- Route `/lab` (`frontend/src/pages/LabPage.tsx`), linked from the home page. It never contacts the server.
- `frontend/src/lab/LabController.ts`: pure lab logic over BoardModel and SimulatedNetwork. Tests: `frontend/src/lab/LabController.test.ts`.
- `frontend/src/lab/randomEdit.ts`: random Commits through BoardModel's public commands.
- `frontend/src/lab/ParticipantPanel.tsx`: one BoardView and one Toolbar per Participant. `Toolbar` takes an optional `keyboard` flag, so only the focused panel answers shortcuts.
- Simulated time is driven from requestAnimationFrame (`tick` with the elapsed ms, clamped to 250 ms). The lab's seed fixes the network and edit randomness; Shape IDs still come from `crypto.randomUUID`.
- e2e: `frontend/e2e/lab.spec.ts`.

## Implementation status (ticket 05)

- Board model adds `bringToFront` and `sendToBack`. Keys come from `generateNKeysBetween` (above the maximum or below the minimum), so the selection keeps its relative order. Ties from concurrent reorders are broken by Shape ID.
- Ellipse is a Shape kind (`kind: 'ellipse'`). Clicks hit its outline and interior (`shapeContainsPoint` in `board/geometry.ts`). Box selection uses the box.
- `tools/boxDrawingTool.ts` builds the Rectangle and Ellipse tools. `ToolContext.newShapeStyle` carries the style last chosen in the Style panel into new Shapes.
- `ui/StylePanel.tsx` is shown while Shapes are selected. Its height is always reserved so that the canvas does not move during a gesture.
- Stacking shortcuts (Toolbar): Ctrl/Cmd+Shift+] brings to front and Ctrl/Cmd+Shift+[ sends to back. Plain ] and [ do the same.

## Implementation status (ticket 09)

- Presence uses y-protocols awareness on the Board's doc. `WebsocketProvider` owns the `Awareness` (`provider.awareness`): local changes go out as type-1 frames, incoming ones are applied, the full local state is sent on every (re)connect, and `destroy()` removes it.
- Server: `backend/src/sketchly/awareness.py` (minimal codec). `live.py` keeps the latest entry per awareness client ID (presence only, never saved), and each connection's announced IDs. `ws.py` relays awareness frames, replays current states to a new connection, and broadcasts removal (null state, clock + 1) for a connection's clients when it closes. Malformed awareness frames are dropped.
- Frontend: `src/presence/` (`Presence.ts`, `identity.ts`, `PeopleList.tsx`, `NameDialog.tsx`). Presence publishes at most every 33 ms (leading and trailing). `BoardView` reports the cursor in Board coordinates and draws remote cursors and selections through the Renderer's context (the single Board-to-screen transform).
- Tests: `frontend/src/presence/Presence.test.ts`, `frontend/tests/server/presence.test.ts`, `frontend/e2e/presence.spec.ts`. The e2e fixture `frontend/e2e/fixtures.ts` stores a default identity so the name prompt does not block other specs.
## Implementation status (ticket 12)

- Arrow kind `arrow`: `start` and `end` are separate keys holding `{type:'free',x,y}` or `{type:'bound',shapeId,ax,ay,x,y}`. Queries return ends `{x,y,attached,shapeId?}` resolved at query time (`board/arrows.ts`).
- Commands: `createArrow`, `setArrowEnd`. Moving or resizing an arrow detaches its bound ends unless the target moves in the same Commit. A Commit to a target refreshes the stored last position of bindings to it.
- Arrows cannot be bound targets. Any Commit touching an arrow turns its dangling bindings into free points.
- `subscribe` reports arrows bound to a changed Shape as changed too.
- Tool `A` (`tools/arrowTool.ts`). The select tool drags an end of a single selected arrow (`tools/selectTool.ts`).

## Implementation status (ticket 07)

- Text and sticky Shapes (`kind: 'text'` and `kind: 'sticky'`) carry `fontSize`, and sticky notes also carry `stickyColor`. Their text is a `Y.Text` under key `text` in the Shape's map. Queries return it as a plain string.
- Board model adds `insertText(id, index, str)` and `deleteText(id, index, length)`, one Commit each. Edits to a Shape that is gone are dropped. `updateShapes` takes `fontSize` and `stickyColor`.
- Tools: `frontend/src/tools/textTool.ts` (T) and `stickyTool.ts` (S), built on `tools/placement.ts`. `ToolContext.edit(id)` opens the editor.
- `frontend/src/canvas/TextEditor.ts` is the HTML text box, positioned by `BoardView.boardToScreenBox` (identity until the camera ticket). `canvas/textEdit.ts` has the input diff and caret mapping, and `canvas/textLayout.ts` the wrapping.
- The page wraps the canvas in a relative `div` so the text box can be positioned over it.
- Tests: `frontend/src/board/text.test.ts`, the text operations in `convergence.test.ts`, and `frontend/e2e/text.spec.ts`.
- Presence and the camera (merged with ticket 08): remote cursors are drawn at a constant screen size through the camera, so the same Board point lands in the same place in every tab whatever its zoom. Remote selections are drawn in Board units. A presence change does not repaint everything: `remoteOverlayBox` (in `canvas/Renderer.ts`) is part of the overlay region, so the old and new places are repainted as a dirty region. Cursor and selection publish at about 30 Hz.
- e2e: `frontend/e2e/presence.spec.ts` checks a cursor drawn at its Board point on a tab zoomed differently, and that moving it erases the old arrow.


## Implementation status (ticket 16)

- Export lives in `frontend/src/export/`. `exportBoard(board, { format, shapeIds?, background, scale })` returns a Blob. It reads only `board.getShapes()`, so every Participant gets the same result. `downloadBlob` starts the download.
- SVG (`svg.ts`) is written straight from Shapes, with no canvas. Freehand outlines reuse `strokeOutline`, arrows use the resolved ends and the same arrowhead geometry, and text is escaped for XML. The viewBox covers the Shapes' painted bounds plus 16 units of padding.
- PNG (`png.ts`) paints onto a detached canvas at 1x or 2x, through `canvas/paint.ts`. That is the same per-Shape code the on-screen Renderer uses. The area is whole Board units, so 2x is exactly double the 1x pixel size.
- `canvas/paint.ts` holds the per-kind drawing (`paintShape`, `paintArrow`, `paintStroke`, `arrowHeadPoints`). The Renderer keeps the overlays and calls these.
- `ui/ExportMenu.tsx` is on the Board page for every role. Export covers the selection if one exists, otherwise the whole Board. It is disabled on an empty Board.
- Tests: `frontend/src/export/export.test.ts` (SVG structure, escaping, viewBox, selection, empty Board) and `frontend/e2e/export.spec.ts` (downloads, 2x dimensions, selection, Viewer, empty Board).

## Implementation status (ticket 11)

- Viewers: the server refuses every update from a Viewer (`refused` / `viewer`) and never applies, broadcasts or logs it. This covers a Viewer's sync step 2 too. Awareness from Viewers is relayed.
- Read-only UI: `BoardView.setReadOnlyReason(reason | null)` switches the Board to read-only. Only select stays active, and every write command is ignored. `ToolContext.readOnly` is set while the Board is read-only. The page passes `VIEWER_READ_ONLY_REASON` for Viewers. The reason is shown with `data-testid="read-only-reason"`.
- Connection hook: `useBoardConnection` returns the role (session role, else the role remembered for the link in `localCopy`) and the latest `refusal`, shown as `refusal-notice`.
- Links: `localCopy.recordLinkSecrets` stores the Edit and View secrets under each of the Board's three secrets on create. `ui/CopyLinks.tsx` offers "Copy Edit link" and "Copy View link" as the role allows. The Owner link is not offered there.
- Presence: Viewers show a `viewing` badge in the people list and "(viewing)" beside their cursor (`remoteLabel` in `canvas/Renderer.ts`).
- Tests: `frontend/tests/server/viewer.test.ts`, `frontend/e2e/viewer.spec.ts`, `frontend/src/tools/readOnly.test.ts`, `frontend/src/canvas/remoteLabel.test.ts`.

## Implementation status (ticket 10)

- Previews travel through Presence (`presence/Presence.ts`, `presence/preview.ts`) and never touch the Board. `PresenceState.preview` is the wire type: a `Preview` is one of four bodies plus a `seq` that Presence bumps on every publish:
  - `stroke`: the last 500 points of an in-progress freehand stroke (`[x, y, pressure]`, rounded to 0.01) and its width;
  - `shapes`: the geometry `{id, x, y, width, height}` of Shapes being moved or resized (at most 500);
  - `outline`: a rectangle or ellipse draft box (the tool decides the kind);
  - `arrow`: an arrow draft (`id` null) or one dragged arrow end (`id` set).
- `BoardView` publishes what the active gesture overlay shows (`bodyOfGesture`) on every tool press and move. Marquee and other gestures that show nothing to others publish nothing. Release and cancel clear the Preview at once, after the Commit has been written.
- `Presence.setPreview` goes through the 33 ms throttle. While a Preview is set, a one-second heartbeat republishes it, so a still pointer still refreshes it. `pausePublishing(true)` is a test seam that stops all publishing, heartbeats included.
- Receivers validate every Preview (`parsePreview`). A malformed Preview, or one over the size caps, makes that Participant's whole state malformed, as before. Receivers stamp each new `seq` with their own clock. A Preview is hidden 5 s after its last change (`PREVIEW_TTL_MS`), and a timer repaints when the next one expires.
- Rendering: `canvas/Renderer.ts` draws a remote stroke with `paintStroke` in the sender's colour, and moved or resized Shapes as copies through `paintShape` at 50% opacity, with a dashed outline. Drafts are dashed outlines and arrows at 60% opacity. `previewBox` gives their bounds, and `remoteOverlayBox` includes them, so presence changes repaint only the regions that changed.
- The Board is never changed by a Preview. The Playwright spec checks Bob's Board positions before release.
- Tests:
  - `frontend/src/presence/preview.test.ts`: parsing and caps, the sender's body, expiry (pure), resolution into ghosts.
  - `frontend/src/presence/Presence.test.ts` (`Presence previews`): publish and clear, the heartbeat, the expiry on the receiver's clock (fake timers), and resume after a pause.
  - `frontend/e2e/previews.spec.ts`: a drag Preview before and after release, a freehand stroke in progress, a frozen sender hidden within about 6 s, and a sender leaving mid-gesture.

## Implementation status (ticket 17)

- Owner endpoints live in `backend/src/sketchly/owner.py` (`router`, mounted in `app.py`). Later Owner actions (replace links, expiry, delete) go on the same router and use its `owner_board` dependency.
- Authorisation: the Owner secret goes in the header `Authorization: Bearer <ownerSecret>`, never in the URL or body. A missing or malformed header is `401` with `WWW-Authenticate: Bearer`. Any other secret (unknown, or the Edit or View secret) is `404` with the same body, so the response never says whether a Board exists.
- `POST /api/owner/lock` and `POST /api/owner/unlock` respond `200 {"locked": bool}`. Both are idempotent.
- Lock: the flag is stored in `boards.locked` (`boards_repo.set_locked`). `LiveBoards.set_locked` then updates the live copy under its lock, if the Board is open, and pushes `{"type":"lock","locked":bool}` to every connected tab. The live copy is loaded with the stored flag (`boards_repo.load_locked`) under the same lock, so a load and a lock change cannot leave a stale flag.
- While locked, every update from every role (Owner included) is refused with `{"type":"refused","reason":"locked"}`. The check runs before the Viewer check. The update is not applied, broadcast or logged. Awareness still flows.
- Frontend:
  - `api.ts` `setBoardLocked(ownerSecret, locked)`.
  - `sync/useBoardConnection.ts` returns `locked` (from the session message, then from `lock` pushes).
  - `ui/OwnerLinkDialog.tsx` (`data-testid="owner-link-dialog"`) is shown once after creation. `BoardPage` keeps the link in component state and then replaces the history entry without its state, so a reload does not show it again.
  - `ui/OwnerMenu.tsx` (`data-testid="owner-menu"`) shows when the browser holds the Owner secret. That is the registry entry, or the tab was opened through the Owner link (the registry then records it). It has Lock/Unlock (`owner-lock-toggle`) and Copy Owner link (`copy-owner-link`).
  - Locked UI: `locked-indicator`, and the read-only reason "This Board is locked by its Owner" (it takes precedence over the Viewer reason). Presence and export are unchanged.
  - The old creator nav of three raw links on `BoardPage` is removed. `CopyLinks` and the Owner dialog and menu replace it.
- Tests:
  - `backend/tests/test_owner.py`: auth (missing, malformed, unknown, Edit and View secrets), the same 404 for every unknown secret, lock and unlock persisted, and no secret in logs.
  - `frontend/tests/server/lock.test.ts`: session reports `locked`; lock and unlock pushed to all tabs; refusals for Editor and Owner, with nothing seen by others and nothing stored (after a restart); awareness on a Locked Board; Editors work again after unlock while Viewers stay refused.
  - `frontend/src/api.test.ts`: `setBoardLocked` sends the secret only in the header.
  - `frontend/e2e/owner.spec.ts`: the dialog is shown once; the menu appears in the creating browser and when opening the Owner link; the lock in one tab disables an editor's tools in another, export stays on, and unlock restores them.
  - e2e helpers: `createBoard` (`e2e/support.ts`) returns the Board page address after dismissing the Owner dialog. `copyViewLink` reads the View link from the clipboard.

## Implementation status (ticket 14)

- Configuration (environment, read in `backend/src/sketchly/config.py`):
  - `MAX_BOARD_BYTES`: largest encoded full state of one Board, default 40 MB (`40 * 1024 * 1024`).
  - `MAX_PARTICIPANTS`: concurrent connections (Editors and Viewers) per Board, default 10.
  - `DB_SIZE_LIMIT_BYTES`: database size above which `POST /api/boards` pauses, default 800 MB.
  - `DB_SIZE_CACHE_SECONDS`: how long a `pg_database_size` reading is reused, default 30.
- Board size (`LiveBoard.try_apply` in `live.py`): an Editor's update is applied only if the Board stays within the limit.
  The size is estimated: exact at load and at each snapshot, then grown by each applied update's length. While the estimate
  plus the update is below 90% of the limit, the estimate decides. Above that, the exact size is measured by applying the
  update to a copy of the live state, so a refused update never touches the live copy.
- A refused update gets `refused` / `too_large` and is not applied, broadcast or logged. When the Board reaches the limit
  (size at or over it), every connection gets `overLimit: true`; the session message carries `overLimit` on connect.
- Participant limit: the join is refused before the session message when the Board has `MAX_PARTICIPANTS` connections, and
  the socket is closed with 4409. The check and the add happen before any await, so concurrent joins cannot overfill a Board.
- Creation pause: `storage.py` (`StorageGate`) reads `pg_database_size(current_database())`, cached for
  `DB_SIZE_CACHE_SECONDS`. Above the limit, `POST /api/boards` returns 503 `{"error":"storage_full"}`.
- Client: close 4409 shows the "This Board is full" screen (`pages/BoardFullScreen.tsx`, `data-testid="board-full"`). An
  over-limit Board sets the read-only reason "This Board is full (40 MB limit) and is now read-only" through
  `BoardView.setReadOnlyReason`; `pages/readOnlyReason.ts` picks the reason (over-limit takes precedence over Viewer).
  The home page shows "New Boards can't be created right now: storage is nearly full" on `storage_full`.
- Tests: `frontend/tests/server/limits.test.ts` (a dedicated server with small limits), `backend/tests/test_limits.py`
  (creation threshold; overLimit at the exact limit and refusal of the next update), `frontend/e2e/limits.spec.ts`
  (the 11th tab; over-limit read-only through a routed socket).

## Implementation status (ticket 18)

- Owner endpoints (`backend/src/sketchly/owner.py`, same Bearer auth and 401/404 rules as lock):
  - `GET /api/owner/board` → `{"locked", "editExpiresAt", "viewExpiresAt"}` (ISO times or null).
  - `POST /api/owner/links/{edit|view}/replace` → `{"secret": "<new>"}`. Only the new hash is stored; the old one matches nothing from that moment.
  - `PUT /api/owner/links/{edit|view}/expiry` with `{"days": null|1|7|30}` → `{"expiresAt"}`. Any other value is 422.
  - `DELETE /api/owner/board` → 204. Removes the Board, its snapshot and log (cascade).
  - The Owner link never expires.
- Disconnects (`live.py` `LiveBoard.disconnect`): each affected connection gets `{"type":"disconnect","reason":...}`, then its socket is closed with the matching code. The connection is tracked by the link it authenticated with (`Participant.link`).
  - `link_replaced` → 4410, `link_expired` → 4411, `deleted` → 4412. Replacement disconnects only the sessions on that link; delete disconnects all.
- Expiry: checked on connect (an expired link closes 4411 after auth, with no session message) and by a background task every `EXPIRY_CHECK_SECONDS` (default 60). The check only looks at live Boards with connections.
- Races, guarded on purpose:
  - Replace and delete write the database first, then look for live connections. A connection joins, then looks its secret up again (`ws.py`). Either the write was already visible (the connection is refused, 4404 or 4411) or the connection was in the list when the write looked (it is disconnected).
  - Delete marks the live copy `deleted` under its lock, then removes the rows. A deleted copy is never flushed, snapshotted or retired, and no update is applied to it, so nothing can recreate the Board. Its own tables cascade, and a join after the delete gets `BoardMissing` (4404).
- Client:
  - `src/sync/disconnect.ts`: the reasons, their plain-words messages, and the close-code mapping. `useBoardConnection` is the one place that acts on them. A `deleted` disconnect removes the local copies (`localCopy.removeBoard`) and shows the "doesn't exist" page with the explanation. A link disconnect keeps the Board on screen, read-only, with the explanation (`data-testid="disconnect-notice"`). An expired link refused on connect shows the same explanation on the "doesn't exist" page.
  - `src/ui/OwnerMenu.tsx`: lock, Copy Owner link, Replace Edit/View link (the new link is shown with a copy button; the local registry is updated so Copy Edit/View link offers it), expiry per link, and Delete Board behind a confirmation (`delete-confirm`).
  - Replacing the link this tab itself uses moves the tab to the new link (`BoardPage` navigates, and keeps the replacement in the page state so the Owner still sees it).
  - Ticket 19 extends `applyDisconnect` in `useBoardConnection.ts` for refused offline edits.
- Board page layout (ticket 18 part B, the canvas-moved-after-connect fix): nothing that appears after connect takes up room above the canvas. The bar (`.board-bar`, fixed height) holds the status line, the Copy links and the Owner menu toggle; the Owner menu opens as a panel over the canvas. Refusal, disconnect, locked and read-only messages overlay the canvas top (`.board-notices`). The Owner link dialog is `position: fixed`. The canvas's view is created in a layout effect, so the toolbar and the canvas appear in the same frame. Keep new chrome out of the page flow above the canvas. Playwright: `e2e/board.spec.ts` (40 repeats on 6 workers) and the full suite.
- Tests:
  - `backend/tests/test_owner_links.py`: auth, validation (days, link name), replace and hash storage, expiry per link and clearing, owner link never expires, delete (rows gone), no secret in logs.
  - `frontend/tests/server/owner-links.test.ts` (dedicated server with `EXPIRY_CHECK_SECONDS=0.2`): replace refuses the old secret and disconnects only that link's sessions with 4410, the View replacement, expiry by moving `*_expires_at` in Postgres (background disconnect 4411, refused on connect), expiry cleared, delete with late updates (no rows after a wait longer than the flush interval), and the 4412/4404 outcomes.
  - `frontend/src/api.test.ts` (Owner actions send the secret only in the header), `frontend/src/sync/disconnect.test.ts`.
  - `frontend/e2e/owner.spec.ts`: replacing the Edit link moves the Owner's tab and disconnects the old Editor with the notice; replacing the View link; expiry; delete with confirmation.

## Implementation status (ticket 19)

- Refusal (`refused`, reasons `locked`, `too_large`, `viewer`): `WebsocketProvider` freezes on the first one, before the control message is emitted.
  A frozen provider (`frozen`, `freeze()`) never sends local changes again, applies no sync messages (so nothing from the Board can merge into the refused copy), and does not reconnect if the socket drops. Presence and control messages still flow, so the tab keeps seeing lock and limit changes.
- `sync/useBoardConnection.ts` shows the refusal (`refused-notice`, `ui/MyVersion.tsx`) with `sync/refusal.ts` wording, "Download my version (PNG|SVG)" (`exportBoard` on the local copy, `sketchly-board.png|svg`) and "Discard my changes". Until discarded, the tab is read-only (`REFUSED_READ_ONLY_REASON`), even if the Owner unlocks.
- On the first refusal the IndexedDB copy is closed and emptied at once (`localCopy.clearData`); only the in-memory Board keeps the refused changes, for the downloads. So reloading, or opening the Board in another tab, without pressing Discard cannot send them again.
- `discardLocalChanges()` (on the ready connection) runs the bootstrap effect again: the old provider and local copy are closed, `localCopy.clearData` empties the Board's IndexedDB stores in place (no database deletion, which waits for other tabs), and a new BoardModel (new client ID) is opened and connected. The old copy is never written back.
- Disconnects: `link_replaced` and `link_expired` close the local copy first, then remove it (`localCopy.remove`), keep the Board on screen read-only, and show the "Download my version" buttons under `disconnect-notice`. A 4404 close (unknown Board or link) also removes the local copy. `deleted` keeps its behaviour (`removeBoard` for every link), with the copy closed first.
- Tests:
  - `frontend/src/sync/WebsocketProvider.test.ts` (`WebsocketProvider refusals`): local changes sent until a refusal; freeze stops sends and incoming sync; no reconnect while frozen; control messages still delivered.
  - `frontend/src/sync/refusal.test.ts`: every reason names the refusal in plain words.
  - `frontend/e2e/refused.spec.ts`: offline edit refused after the Owner locks; both downloads; discard; reload; unlock (the refused edit never returns). Refused, then reload without Discard after an unlock: the refused edit never returns. Link replaced while connected: the notice offers downloads; the local copy is gone; reloading the old link shows the doesn't-exist page.
  - The server side is covered by `frontend/tests/server/lock.test.ts` (refused updates are not seen by others and not stored, also after a restart).

## Implementation status (ticket 23: Clear board and removing Participants)

- Browser ID (`src/presence/identity.ts` `browserId()`): a UUID in localStorage `sketchly.browserId`, shared by the browser's tabs. It is sent in the auth message as `{"type":"auth","secret":...,"browser":"<id>"}` (optional; the server ignores a value that is not 1–64 printable characters).
- Authors: `BoardModel` takes `{ authorId }` and stamps `createdBy` on every Shape it creates, arrows included. `ownShapeIds()` lists this browser's Shapes. Shapes from before this change have no author; only "Clear entire Board" removes them.
- Clear (`src/ui/ClearBoard.tsx`, toolbar, Editors only): the Owner chooses "Clear my work" or "Clear entire Board"; an Editor confirms "Clear my work". Both are one `deleteShapes` Commit, so one Undo restores them. It is client-side, like any delete: an Editor could already delete any Shape.
- Removing (`POST /api/owner/participants/{clientId}/remove`, body `{"byBrowser": "<owner browser id>"}` optional → `{"keptOut": bool}`):
  - The target is the connection that announced that awareness clientId. 404 if none; 409 if it is on the Owner link or shares the Owner's browser ID.
  - With a browser ID, the browser is stored in `board_removals` (migration `0003_removals`), and every non-Owner connection of that browser gets `{"type":"disconnect","reason":"removed"}` and close 4413. Without one, only that connection is closed (`keptOut: false`).
  - `ws.py` refuses a stored browser with 4413 before joining and again after it (the same race guard as replace and delete). The Owner link is never refused.
  - `GET /api/owner/board` adds `removedCount`; `DELETE /api/owner/removals` → `{"cleared": n}` lets everyone back in ("Let them back in" in the Owner menu).
  - The client handles `removed` like `link_replaced`: the local copy is dropped and the Board stays on screen read-only with the notice. Why this is per browser and not stronger: ADR 0006.
- UI: the remove button is on each remote row of the people list, Owner only, behind a confirmation (`remove-dialog`). `Modal` now renders through a portal into `document.body`, because the toolbar's backdrop filter made it the containing block of the fixed backdrop.
- Tests: `backend/tests/test_owner_links.py`, `frontend/tests/server/removal.test.ts`, `frontend/src/board/authors.test.ts`, `frontend/src/sync/disconnect.test.ts`, `e2e/clear-remove.spec.ts`.
