# 17: Owner link, lock and unlock

**What to build:** When a Board is created, the Owner link is shown once with a prompt to bookmark it, and the Owner secret is remembered in the creating browser. Whenever the browser holds the Owner secret for a Board, an Owner menu appears. Owner actions are HTTP endpoints authorised by the Owner secret. The first is lock and unlock: a Locked Board refuses every change from everyone, the Owner included; all connected tabs are told immediately, and show a locked indicator with editing tools disabled, while Presence and export keep working.

**Blocked by:** 11 (View link and Viewers)

**Status:** ready-for-agent

- [ ] Creation shows the Owner link once; the Owner menu appears in the creating browser and when opening the Owner link
- [ ] Owner endpoints reject requests without a valid Owner secret
- [ ] Server-surface test: updates to a Locked Board are refused for every role and reported
- [ ] Locking and unlocking are pushed to all connected tabs immediately
- [ ] Locked indicator shows; editing tools are disabled; cursors and export still work
- [ ] Playwright: Owner locks in tab A, tab B's tools disable
