# 03: Pages, dialogs, panels and notices

**What to build:** Style everything around the Board's bars. The home page: a centred column with the wordmark, one sentence saying what Sketchly is, a primary "Create Board" button, the backend status as a quiet muted line, and the Conflict lab link. The waking-up, "This Board doesn't exist" and Board-full pages: the same centred card layout with a title, one or two sentences and a way home. The name dialog, the Owner link dialog and the delete confirmation: modal cards (`--radius-lg`, `--shadow-popover`) over a translucent backdrop, with a primary and a secondary button, focus moved into the dialog and Escape to close where closing is allowed. The Owner menu panel: a popover card with three sections (Lock, Links with replace and expiry controls, and a Danger zone with Delete Board in `--color-danger`). The People panel: a small card listing each Participant with a coloured dot (or initial avatar) and name, "(you)" muted. Notices (refused, disconnect, read-only reason, locked, over the limit, viewing badge, copy status): one inline notice component with info, warning and danger variants, an icon, the message, and its actions as buttons, placed in flow under the tool bar.

**Blocked by:** 01 (Design foundations)

**Status:** ready-for-agent

- [ ] Home, waking, not-found and full pages use the shared centred layout, checked in screenshots at 1440×900 and 390×844
- [ ] Dialogs are modal cards with a backdrop, trap focus while open, and keep their `data-testid`s and button names
- [ ] The Owner menu panel has the three sections, and Delete Board is styled as destructive
- [ ] The People panel and all notices use the shared styles; every notice keeps its `role`, `data-testid` and wording
- [ ] All tests pass; existing assertions unchanged
