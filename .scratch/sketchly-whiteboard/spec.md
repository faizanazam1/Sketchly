# Sketchly: real-time collaborative whiteboard

Status: ready-for-agent

## Problem Statement

A small group of friends (never more than 4–5 people at once) want to sketch together on a shared whiteboard: boxes, arrows, freehand strokes, text and sticky notes. Everyone should see the same Board in real time, keep working when the connection drops, and never lose work or end up looking at different versions of the same Board. Existing tools (tldraw, Excalidraw) already do this, but the point of Sketchly is to build the hard part: conflict-free multi-user editing, saving and offline sync. That work should be visible and convincing to someone reviewing the project, not hidden behind the drawing tools.

The project runs entirely on free hosting tiers with no credit card: a server that sleeps when idle and takes about a minute to wake, a database capped at 1 GB, and no persistent server disk.

## Solution

A web app where anyone can create a Board and share it through secret links, with no accounts:

- An **Edit link** lets people draw on the Board together, with live cursors, selections and Previews of what others are doing.
- A **View link** lets people watch without changing anything.
- An **Owner link**, given only to whoever created the Board, lets them lock and unlock the Board, replace or set expiry on the other two links, and delete the Board.

Every browser keeps a local copy of each Board it opens, so edits made offline survive a reload and merge automatically when the connection returns. When the server is asleep, a Board the browser has seen before opens instantly from the local copy. If the server refuses offline changes (the Board was locked or deleted, or the link replaced or expired), the Participant is told, can download their version as an image, and the Board resets to the saved copy.

Two features show off the sync work:

- **Bound arrows** that stay attached to Shapes even when several people move, resize or delete those Shapes at once.
- A public **Conflict lab** where visitors run several simulated Participants over an unreliable simulated network and watch every copy of the Board converge.

## User Stories

### Creating and opening Boards

1. As a visitor, I want to create a new Board from the home page with one click, so that I can start drawing immediately.
2. As a Board's creator, I want to be shown the Owner link once when the Board is created, with a clear prompt to bookmark it, so that I keep owner rights even if my browser data is cleared.
3. As a Board's creator, I want my browser to remember that I'm the Owner, so that I see the Owner menu without opening the Owner link every time.
4. As a Board's creator, I want to copy the Edit link and the View link easily, so that I can share the Board with friends.
5. As an Editor, I want to open a Board just by visiting its Edit link, so that joining needs no sign-up.
6. As a Viewer, I want to open a Board just by visiting its View link, so that I can watch without needing an account.
7. As a Participant, I want to choose a display name the first time I open a Board, so that others know who I am.
8. As a Participant, I want my name and an automatically assigned colour remembered in my browser, so that I don't have to enter them again.
9. As a Participant, I want to change my display name later, so that I can fix typos or rename myself.
10. As a visitor, I want a clear "This Board doesn't exist" page when a link is wrong, deleted or expired, so that I'm not left looking at a blank canvas.
11. As a visitor, I want a "This Board is full" screen when 10 Participants already have it open, so that I understand why I can't join.
12. As a visitor, I want to be told that new Boards can't be created right now when the service's storage is nearly full, so that I understand the failure.

### Drawing tools

13. As an Editor, I want to draw rectangles, so that I can make boxes for diagrams.
14. As an Editor, I want to draw ellipses, so that I can make circles and ovals.
15. As an Editor, I want to draw straight arrows, so that I can connect ideas.
16. As an Editor, I want to draw freehand strokes that look smooth and respond to pen pressure where available, so that sketching feels natural.
17. As an Editor, I want to place text anywhere on the Board and type into it, so that I can label things.
18. As an Editor, I want to place sticky notes with text, so that I can jot down ideas.
19. As an Editor, I want to pick a tool from a toolbar and with keyboard shortcuts, so that switching tools is quick.
20. As an Editor, I want to change the stroke colour, fill colour and stroke width of Shapes, so that I can style my drawing.
21. As an Editor, I want to change the font size of text Shapes and sticky notes, and the colour of sticky notes, so that text is readable and organised.

### Selecting and editing

22. As an Editor, I want to click a Shape to select it, so that I can change it.
23. As an Editor, I want to shift-click and drag a selection box to select several Shapes, so that I can change them together.
24. As an Editor, I want to drag selected Shapes to move them, so that I can rearrange the Board.
25. As an Editor, I want to resize Shapes with handles, so that I can adjust their size.
26. As an Editor, I want to delete selected Shapes with a key or button, so that I can remove mistakes.
27. As an Editor, I want to bring Shapes to the front or send them to the back, so that I control what's on top.
28. As an Editor, I want to double-click a text Shape or sticky note to edit its text, so that I can change what it says.
29. As an Editor, I want moving several Shapes at once to be a single undo step, so that undo matches what I did.

### Bound arrows

30. As an Editor, I want an arrow end to attach to a Shape when I drop it on that Shape, so that the arrow connects them.
31. As an Editor, I want an attached arrow to follow its Shape when the Shape is moved or resized, by me or anyone else, so that diagrams stay connected.
32. As an Editor, I want an arrow end to stay where it was and show as unattached if its Shape is deleted, even if the delete happened at the same moment as I attached it, so that the arrow never points at nothing.
33. As an Editor, I want to drag an attached arrow end away from its Shape to detach it, so that I can reconnect it elsewhere.
34. As an Editor, I want arrows drawn up to the outline of their Shape rather than to its centre, so that diagrams look clean.

### Viewing the Board

35. As a Participant, I want to zoom with the wheel or a pinch and pan by dragging with a modifier or two fingers, so that I can work on large Boards.
36. As a Participant, I want my zoom and pan to be my own and not move other people's views, so that we can each look at different parts of the Board.
37. As a Participant, I want drawing to stay smooth on a Board with thousands of Shapes, so that big Boards stay usable.
38. As a Participant on a tablet or phone, I want touch and pen to work for drawing, selecting and pinch-zooming, so that I can join from a touch device even without a mobile layout.

### Seeing each other

39. As a Participant, I want to see other Participants' cursors labelled with their names and colours, so that I know who is where.
40. As a Participant, I want to see what other Participants have selected, outlined in their colour, so that we don't trip over each other.
41. As a Participant, I want to see a live Preview of a Shape someone else is drawing, dragging or resizing before they release, so that collaboration feels live.
42. As a Participant, I want a Preview to disappear if its owner drops offline mid-action, so that frozen ghosts don't clutter the Board.
43. As a Participant, I want a list of who currently has the Board open, so that I know who's here.
44. As a Participant, I want Viewers shown in that list and with their cursors, marked with a "viewing" badge, so that I know who's watching.
45. As a Participant with two tabs open, I understand that each tab appears separately, so that each tab's cursor shows where it actually is.

### Collaborating safely

46. As an Editor, I want to edit any Shape on the Board, whoever drew it, so that collaboration has no artificial ownership.
47. As an Editor, I want undo and redo to affect only my own Commits, so that I never revert someone else's work.
48. As an Editor, I want undo to leave alone a Shape someone else deleted, rather than bringing it back, so that their delete is respected.
49. As an Editor, I want my changes to a Shape's colour and someone else's move of the same Shape both to survive, so that concurrent edits to different properties don't erase each other.
50. As an Editor, I want two people typing into the same sticky note at once to both have their characters kept, so that no typing is lost.
51. As an Editor, I want my drag to be dropped quietly if someone deletes that Shape while I'm dragging, so that deleted Shapes don't come back.
52. As an Editor, I want everyone's Board to look exactly the same once all changes have arrived, so that we can trust what we see.

### Offline and cold starts

53. As an Editor, I want to keep drawing when my connection drops, so that a flaky network doesn't stop me.
54. As an Editor, I want edits I made offline to survive a page reload or a closed tab, so that I don't lose work before reconnecting.
55. As an Editor, I want my offline edits to merge with everyone else's automatically when I reconnect, so that I don't have to resolve conflicts by hand.
56. As a Participant, I want to see whether I'm connected, connecting or offline, so that I know whether my changes have reached others.
57. As a Participant reopening a Board this browser has seen before, I want it to open instantly from my local copy while the server wakes, so that a sleeping server doesn't block me.
58. As a Participant opening a Board for the first time while the server is asleep, I want a "waking up the server" screen that moves on automatically once the server responds, so that I know it's coming.
59. As an Editor whose offline changes were refused because the Board was locked, the link was replaced or expired, or the Board was deleted, I want a notice explaining why, so that I understand what happened.
60. As that Editor, I want to download my version as PNG or SVG before the Board resets, so that my offline work isn't simply lost.
61. As that Editor, I want my local copy reset to the saved Board afterwards, or removed if the Board was deleted, so that refused changes never reappear later.

### Ownership

62. As an Owner, I want to lock the Board so nobody, including me, can change it, so that a finished drawing stays as it is.
63. As an Owner, I want to unlock a Locked Board, so that we can keep working on it.
64. As a Participant on a Locked Board, I want a clear "locked" indicator, editing tools disabled, and cursors and export still working, so that I understand why I can't edit.
65. As an Owner, I want to replace the Edit link or the View link, with the old one stopping at once and anyone using it disconnected, so that I can cut off a leaked link.
66. As an Owner, I want to set an expiry of never, 1 day, 7 days or 30 days on the Edit link and the View link separately, so that access ends on its own.
67. As a Participant using a link that expires while I'm connected, I want to be disconnected with an explanation, so that I know why I lost access.
68. As an Owner, I want to delete the Board permanently at any time, with a confirmation, so that I can clean up when I'm done.
69. As a Participant on a Board its Owner deletes, I want to be told it was deleted and have my local copy removed, so that I'm not left on a ghost Board.
70. As an Owner, I want Owner actions available only to me, so that Editors can't lock, delete or change links.

### Limits

71. As an Editor, I want Boards to hold a lot of content (up to 40 MB of saved data, tens of thousands of simple Shapes), so that stress-test demos are impressive.
72. As an Editor on a Board that has reached its size limit, I want a clear message that the Board is full and has become read-only, so that I understand why my changes aren't saved.
73. As the person running the service, I want new Board creation to pause once the database passes about 800 MB, so that existing Boards never break because of the 1 GB free-tier cap.
74. As the person running the service, I want at most 10 Participants per Board, so that one widely shared link can't overload the single free server.

### Export

75. As a Participant, I want to export the selected Shapes, or the whole Board when nothing is selected, as PNG or SVG, so that I can use the drawing elsewhere.
76. As a Participant, I want to choose a background or transparency and, for PNG, 1× or 2× scale, so that exports fit where I'll use them.
77. As a Viewer, I want export to work for me too, so that I can save what I'm watching.

### Conflict lab

78. As a portfolio visitor, I want to open a public Conflict lab page without creating a Board, so that I can see the sync engine at work.
79. As a lab visitor, I want 2–5 simulated Participants side by side, each with its own copy of the Board that I can draw on, so that I can make concurrent edits myself.
80. As a lab visitor, I want controls for delay, dropped messages, reordering and disconnecting each simulated Participant, so that I can make the network hostile.
81. As a lab visitor, I want a "random edits" button, so that I can generate lots of conflicts quickly.
82. As a lab visitor, I want a "settle" button that delivers everything still in flight, so that I can see whether the copies converge.
83. As a lab visitor, I want a live indicator showing whether all copies are identical, with a fingerprint per copy, so that convergence is visible, not just claimed.
84. As a lab visitor, I want to see messages queued in the simulated network, so that I can see the conflicts as they happen.

### Developer-facing

85. As the developer, I want generated-input tests that make random concurrent edits under random delivery and prove convergence, so that I can trust the model.
86. As the developer, I want tests that run real Yjs clients against the real Python server, so that a Yjs or pycrdt upgrade that breaks compatibility fails CI.
87. As the developer, I want a README table of measured results (convergence runs, sync delay, stored bytes per 1,000 Shapes before and after compaction, cold-start time), so that the project's claims are backed by numbers.
88. As the developer, I want every push to run all tests in CI and every merge to `main` to deploy automatically, so that the live demo is always current.
89. As the developer, I want the whole stack to run locally with one Docker Compose command, so that development and hosting stay alike.

## Implementation Decisions

Recorded architectural decisions live in ADRs 0001–0005 (own Canvas renderer, one server process, server keeps a live copy of each open Board, save on release, secret links instead of accounts). The terms used here are defined in the glossary.

### Repository and stack

- A monorepo with a frontend app and a backend app side by side, each with its own Dockerfile, plus a root Docker Compose file that runs frontend, backend and Postgres. The existing Python package moves into the backend half.
- Frontend: React, Vite, TypeScript; `yjs`, `y-protocols`, `y-indexeddb`, `perfect-freehand`, `fractional-indexing`. React renders only the toolbar, panels and dialogs. The canvas is driven directly by the Board model, with no extra state library.
- Backend: FastAPI, uvicorn, pycrdt, psycopg 3 (async, pooled) with plain SQL, and Alembic migrations written as raw SQL. No ORM.
- Hosting: frontend on Cloudflare Pages; backend on a free Render web service from its Dockerfile; Postgres on Neon free. No Redis anywhere.

### Board model (frontend module)

- One deep module that wraps one Board's shared Yjs document and is the only code that reads or writes it. The renderer, tools, Conflict lab, export and tests all go through it.
- Its interface:
  - **Commands:** create Shape; update Shape properties; move and resize a set of Shapes; delete Shapes; bring to front or send to back; attach or detach an arrow end; edit text. Each call is one Commit, applied in a single transaction tagged with this Participant's origin, so it's one undo step.
  - **Undo and redo:** scoped to this Participant's origin only.
  - **Queries:** Shapes in stacking order, with Bound arrow end positions already worked out; a Shape by ID; the Shapes under a point or inside a rectangle.
  - **Subscriptions:** a change notification carrying which Shapes changed, for dirty-region redraws.
- Stored layout:
  - A top-level map from Shape ID to a per-Shape map. Each property is its own key, so concurrent edits to different properties both survive.
  - Shape kinds: rectangle, ellipse, arrow, freehand, text, sticky note.
  - Common properties: kind, position, size, stroke colour, fill colour, stroke width, and an order key.
  - Text and sticky notes also have font size and a character-level shared text. Sticky notes also have a colour.
  - Freehand strokes store their points (rounded, with pressure) as one value written once at Commit and never edited.
  - Each arrow end is either a free point or a binding. A binding holds the target Shape's ID, an attach point relative to the target (0–1 of width and height), and the last absolute position.
- Stacking order: a fractional-index key per Shape. "Bring to front" generates a key above the current maximum. Equal keys from concurrent changes are ordered by Shape ID.
- Bound arrow positions are worked out at query time from the target's current geometry and clipped to the target's outline. If the target doesn't exist, the end uses its stored last position and is reported as unattached. Any later Commit to that arrow replaces the dangling binding with a free point.
- Delete wins: deleting removes the Shape's entry. A Commit that refers to a Shape no longer present is dropped, not re-created.
- Malformed or unknown Shapes (missing or wrongly typed properties) are skipped by queries rather than causing errors, because the server doesn't check what's inside a change.

### Simulated network (frontend module)

- Connects several Board models without a server. Per connection it has settings for delay range, drop rate, reorder and duplicate delivery, and disconnect/reconnect. It has a "settle" operation that delivers everything queued, and an inspectable queue.
- On reconnect it resyncs the copies by exchanging state vectors, the same way the real server does.
- It's shared by the Conflict lab and the convergence tests.

### Presence

- Uses the Yjs awareness protocol. Each Participant publishes:
  - name and colour;
  - role: Editor or Viewer (self-reported; acceptable given the trust model);
  - cursor position in Board coordinates;
  - selected Shape IDs;
  - an optional Preview: the in-progress stroke points, or the moved/resized geometry of the Shapes being dragged.
- Cursor and Preview updates are throttled to about 30 Hz. During a gesture, Presence is refreshed at least once a second even if the pointer is still. Previews not refreshed for about 5 seconds are hidden.
- Gestures (drawing, dragging, resizing) only write to the Board model once, on pointer release. Typing writes on each keystroke.

### Renderer and interaction (frontend)

- Hand-written Canvas 2D renderer that draws the Board model's query results plus other Participants' Presence (cursors, selections, Previews).
  - Redraws only the regions that changed, using the change notifications.
  - Freehand outlines come from `perfect-freehand`.
- Input uses the browser's unified pointer events, so mouse, touch and pen work alike; pinch zooms and pans.
  - The camera (zoom and pan) is local state and is never shared.
- Text and sticky note editing uses a positioned HTML text box over the canvas. It's wired to the Shape's shared text, so concurrent typing merges character by character.
- When the Board is Locked, the client is a Viewer, or the Board is over its size limit, editing tools are disabled and the reason is shown.

### Connection and local copy (frontend)

- A thin client sync provider built on `y-protocols` (sync and awareness messages) over a WebSocket. It sends the link secret as the first message after the socket opens, before any sync message, and never puts it in the URL.
- Every Board the browser opens is kept locally with `y-indexeddb`, along with the link secret used and, for the creator, the Owner secret.
- Startup:
  - If a local copy exists, the Board renders immediately with a connection-status banner.
  - If no local copy exists, the app polls the server's health endpoint and shows the "waking up the server" screen until the server responds.
- Rejection handling: when the server reports a refusal (locked, link replaced, link expired, Board deleted, Board too large), the client:
  1. stops sending;
  2. shows a notice with the reason;
  3. offers "Download my version" (PNG or SVG) from the local copy;
  4. then either discards the local copy and resyncs from the server, or, for a deleted Board, removes the local copy and shows the "doesn't exist" page.

  Refused changes can therefore never reappear later.
- A heartbeat runs while a Board is open. It keeps the Render service awake and detects dead connections.

### Server: live Boards and sync

- A registry in the single server process holds one live pycrdt document per open Board.
  - It's created on the first connection by loading the latest snapshot plus any later updates from Postgres.
  - It's dropped when the last Participant leaves, after a final save and compaction.
- WebSocket endpoint, one connection per Participant per Board:
  1. The first message must be the link secret. The server resolves it to a Board and a role (Editor, including someone opening the Owner link, or Viewer). It refuses unknown, replaced or expired secrets, and refuses an 11th concurrent connection with "Board full".
  2. The server then replies with a session message: role, lock state, and whether the Board is over its size limit.
  3. After that it speaks the standard Yjs sync and awareness protocol using pycrdt's helpers. On connect it answers the client's state vector with only the missing updates.
- Control messages from server to client: lock state changed; change refused (with reason); disconnecting (link replaced, link expired, Board deleted). Close codes match those reasons.
- Access checks happen on every incoming update. Updates from Viewers, updates to a Locked Board, and updates that would take a Board over 40 MB are refused and reported to the sender. Everything else is applied to the live copy and broadcast to the other connections on that Board. The server doesn't check what's inside an update.
- Updates are saved by appending them to an update log, batched about once a second. On shutdown the batch is flushed. Connected browsers act as the backup for anything not yet written.
- Compaction: when a Board's log since its last snapshot exceeds about 500 updates, and when the last Participant leaves, the server writes the full current state as a new snapshot and deletes the replaced snapshot and log entries in the same transaction. Yjs garbage collection stays on, since there is no version history.
- Board size is measured as the encoded full state of the live copy. It's checked when applying updates and recorded with each snapshot.
- A background check about once a minute disconnects sessions whose link has expired.

### Server: HTTP API

- Create Board: refused once the database size passes about 800 MB (the size reading is cached briefly). Otherwise it creates the Board with three fresh 128-bit random secrets and returns the Board ID and the Edit, View and Owner links.
- Owner actions, each authorised by the Owner secret:
  - lock and unlock;
  - replace the Edit link or the View link (returns the new link and disconnects sessions that used the old one);
  - set expiry on the Edit link or the View link (never, 1, 7 or 30 days);
  - delete the Board (removes everything and disconnects all its sessions with the "deleted" reason).
- Health endpoint for the waking-up screen.
- Secrets are never logged. The secrets themselves are not stored; only their SHA-256 hashes are stored and looked up. This is a clarification added in this spec: a database leak then doesn't leak working links.

### Database schema

- **Boards:** ID; hashes of the Edit, View and Owner secrets; Edit and View link expiry (nullable); locked flag; current size in bytes; created and updated timestamps.
- **Snapshots:** Board ID; encoded state; size; created timestamp. At most one current snapshot per Board.
- **Update log:** Board ID; sequence number; encoded update; created timestamp.
- Deleting a Board cascades to its snapshots and log.

### Conflict lab (frontend page)

- A public page built from 2–5 Board models connected by the simulated network. Each copy is shown with the real renderer and is fully interactive. It has the network controls, "random edits", "settle", a view of the queued messages, and a convergence indicator that compares a fingerprint of each copy's encoded state.

### Export (frontend)

- Built from Board model queries, so it works identically for Editors, Viewers, Locked Boards and refused offline copies.
- SVG is generated directly from Shapes. PNG is drawn onto an offscreen canvas at 1× or 2×.
- It covers the selection if there is one, otherwise the whole Board, with an optional background.

### CI and deployment

- GitHub Actions on every push: lint and type checks for both apps; frontend tests; backend tests against a throwaway Postgres service; the cross-language convergence tests; the Playwright two-tab tests.
- The existing `authorship` workflow is left unchanged.
- Cloudflare Pages and Render deploy automatically from `main`.

## Testing Decisions

- A good test only exercises behaviour through a module's public interface and states its expectations in terms a Participant would recognise (Shapes, Commits, what each copy shows, what the server refuses). It doesn't depend on Yjs internals, private functions or the database layout, so internals can be restructured without rewriting tests.
- There are three test seams, and nothing is tested below them:
  1. **Board model with the simulated network** (Vitest and fast-check).
     - Generated tests make random sequences of Commits and undo/redo across 2–5 Board models, with random delay, drops, duplication, reordering and disconnects. They then settle and assert:
       - every copy's Shapes are identical;
       - every Bound arrow end either points at an existing Shape or is reported as unattached;
       - stacking order is the same everywhere;
       - no Shape deleted by anyone reappears through a concurrent Commit;
       - undo affects only the undoing Participant's own Commits.
     - Example-based tests pin down specific rules, such as different-property edits both surviving, concurrent typing merging, delete winning over a drag, and arrow ends falling back.
  2. **The server's public surface** (pytest plus Node Yjs clients).
     - The real FastAPI app runs against a throwaway Postgres. Clients built on the Board model connect over real WebSockets and HTTP.
     - These tests cover:
       - cross-language convergence: the server's state matches each client's state exactly;
       - a reconnecting client receiving only what it's missing;
       - saving and reloading after the server drops the live copy;
       - compaction preserving state and shrinking storage;
       - Viewers being refused;
       - lock and unlock;
       - link replacement and expiry, including disconnecting active sessions;
       - deletion;
       - the 40 MB per-Board limit;
       - the 800 MB creation pause;
       - the 10-Participant limit;
       - secrets never appearing in logs or plain in the database.
  3. **The browser** (Playwright, two tabs or two browser contexts). A small set covering:
     - each tool drawing a Shape that appears in the other tab;
     - cursors, selections and Previews showing in the other tab;
     - offline edits surviving a reload and merging on reconnect;
     - the refused-offline-changes notice and download;
     - a Locked Board disabling tools;
     - PNG and SVG export producing files;
     - the waking-up screen;
     - the "Board is full" screen.
- The Canvas renderer is not tested directly. Its inputs (Board model queries) are covered by seam 1 and its wiring by seam 3.
- Measurements for the README results table come from scripted runs at seams 1 and 2, locally and against the deployed service:
  - convergence runs and failures;
  - median and 95th-percentile delay from a change in one client to its arrival in another;
  - stored bytes per 1,000 Shapes before and after compaction;
  - cold-start time.

  No high-traffic load test.
- Prior art: none yet; this is a fresh repository. These seams establish the patterns later features should follow.

## Out of Scope

- User accounts, sign-in, teams and permissions beyond the three secret links.
- Version history and time-travel (would need garbage collection off and an unbounded log).
- Image uploads and object storage.
- Comments, templates, presentations, AI generation.
- Multiple server instances, Redis, or any horizontal scaling.
- Following another Participant's viewport (nice-to-have, not in this spec).
- Grouping one browser's tabs into a single person in the people list (nice-to-have, not in this spec).
- A "Finished" state separate from Locking.
- Recovering lost Owner links.
- A list of "my Boards" on the home page.
- Shape rotation, grouping, curved or elbow arrows, and alignment tools.
- A phone-specific layout.
- Checking the contents of changes on the server.
- Server-checked roles in Presence.
- Load testing for high traffic.

## Further Notes

- `brief.md` is a historical record only and isn't a source of requirements for this spec.
- pycrdt publishes `abi3` wheels built for Python 3.11+, so it works with the project's required Python 3.15.
- Pin `yjs`, `y-protocols` and `pycrdt` versions together. Upgrade them only in the same change as a green cross-language test run.
- The size figures behind the 40 MB limit: roughly 200–300 bytes per simple Shape and 1–2 KB per freehand stroke, compacted. That's tens of thousands of simple Shapes, or 10,000+ strokes, per Board. Treat these as estimates for the README measurements to confirm.
