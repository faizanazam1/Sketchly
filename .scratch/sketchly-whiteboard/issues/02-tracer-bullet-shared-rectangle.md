# 02: Tracer bullet: a rectangle drawn in one tab appears in another

**What to build:** The thinnest end-to-end path through the whole system. A visitor creates a Board from the home page and lands on it via its Edit link. Drawing a rectangle in one tab makes it appear in a second tab on the same Edit link, and it's still there after both tabs close and the server drops its live copy. This introduces the Board model (create a rectangle, list Shapes, change notifications), a minimal Canvas renderer with a rectangle tool, the client sync provider that sends the link secret as its first message, the create-Board HTTP endpoint (three random secrets, stored only as hashes), the WebSocket endpoint that checks the Edit secret, holds a live pycrdt copy, speaks the Yjs sync protocol and appends updates to the update log, and the Boards, snapshots and update-log tables.

**Blocked by:** 01 (Monorepo scaffold and CI skeleton)

**Status:** ready-for-agent

- [ ] Creating a Board returns its ID and Edit, View and Owner links; only SHA-256 hashes of the secrets are stored, and secrets never appear in logs
- [ ] Opening the Edit link connects; an unknown secret gets a "This Board doesn't exist" page
- [ ] A rectangle drawn in tab A appears in tab B on the same Board (Playwright, two browser contexts)
- [ ] After all Participants leave and the server drops the live copy, reopening the Board shows the rectangle (loaded from Postgres)
- [ ] Server-surface test: Node Yjs clients built on the Board model connect to the real app with a throwaway Postgres, make changes, and the server's state matches each client's state exactly
- [ ] The link secret is sent in the first WebSocket message, never in the URL
- [ ] CI runs the cross-language test (with a Postgres service) and the Playwright test
