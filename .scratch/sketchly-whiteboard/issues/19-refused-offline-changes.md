# 19: Handling refused offline changes

**What to build:** When the server refuses a Participant's changes (Board locked, link replaced, link expired, Board deleted, Board over the size limit), the client stops sending, shows a notice with the reason, and offers "Download my version" as PNG or SVG from the local copy. Afterwards it discards the local copy and resyncs from the server, or, for a deleted Board, removes the local copy and shows the "doesn't exist" page. Refused changes can never reappear later, for example after an unlock.

**Blocked by:** 14 (Limits), 15 (Offline copy and cold starts), 16 (PNG and SVG export), 18 (Replace links, link expiry, delete Board)

**Status:** ready-for-agent

- [ ] Each refusal reason produces a notice naming it
- [ ] "Download my version" exports the local copy as PNG or SVG before reset
- [ ] After the notice, the local copy matches the server's copy, or is removed for a deleted Board
- [ ] Playwright: edit offline, Owner locks meanwhile, reconnect: notice shown, download works, offline edits are gone, and stay gone after the Owner unlocks
