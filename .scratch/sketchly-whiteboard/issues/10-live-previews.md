# 10: Live previews of in-progress actions

**What to build:** While someone draws a stroke, drags or resizes, the other Participants see a Preview of it live, sent through Presence rather than written to the Board. During a gesture, Presence is refreshed at least once a second even if the pointer is still. Previews not refreshed for about 5 seconds are hidden, so a Participant who drops offline mid-gesture doesn't leave a frozen ghost. On release the Preview is replaced by the Commit.

**Blocked by:** 06 (Freehand strokes), 09 (Presence: names, cursors, selections, people list)

**Status:** ready-for-agent

- [x] Others see an in-progress freehand stroke, drag and resize live
- [x] The Board itself doesn't change until release
- [x] Presence is refreshed during a still gesture; Previews older than about 5 seconds are hidden
- [x] Playwright: tab B sees tab A's drag Preview before release, then the committed result

## Comments

- Implemented as `docs/implementation.md` describes (ticket 10). The Preview travels through Presence as a `preview` on the awareness state; the Board is written once, on release.
- Covered by Vitest (`presence/preview.test.ts`, `presence/Presence.test.ts`) and Playwright (`e2e/previews.spec.ts`). The resize Preview uses the same geometry path as the drag, but no Playwright case drags a resize handle.
