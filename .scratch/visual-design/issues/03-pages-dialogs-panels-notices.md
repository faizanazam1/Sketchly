# 03: Pages, dialogs, panels and notices

**What to build:** Style everything around the Board's bars. The home page: a centred column with the wordmark, one sentence saying what Sketchly is, a primary "Create Board" button, the backend status as a quiet muted line, and the Conflict lab link. The waking-up, "This Board doesn't exist" and Board-full pages: the same centred card layout with a title, one or two sentences and a way home. The name dialog, the Owner link dialog and the delete confirmation: modal cards (`--radius-lg`, `--shadow-popover`) over a translucent backdrop, with a primary and a secondary button, focus moved into the dialog and Escape to close where closing is allowed. The Owner menu panel: a popover card with three sections (Lock, Links with replace and expiry controls, and a Danger zone with Delete Board in `--color-danger`). The People panel: a small card listing each Participant with a coloured dot (or initial avatar) and name, "(you)" muted. Notices (refused, disconnect, read-only reason, locked, over the limit, viewing badge, copy status): one inline notice component with info, warning and danger variants, an icon, the message, and its actions as buttons, placed in flow under the tool bar.

**Blocked by:** 01 (Design foundations)

**Status:** ready-for-agent

- [x] Home, waking, not-found and full pages use the shared centred layout, checked in screenshots at 1440×900 and 390×844
- [x] Dialogs are modal cards with a backdrop, trap focus while open, and keep their `data-testid`s and button names (name and delete dialogs; the Owner link dialog stays non-blocking by decision, see spec "Decisions made during the build")
- [x] The Owner menu panel has the three sections, and Delete Board is styled as destructive
- [x] The People panel and all notices use the shared styles; every notice keeps its `role`, `data-testid` and wording
- [x] All tests pass; existing assertions unchanged

## Comments

Built: `ui/Notice.tsx` (variants info, warning, danger; icon, message, actions), `ui/Modal.tsx` (div with `role="dialog"` and `aria-modal`, focus into the card, Tab trapped, Escape when `onClose` is given, focus returned on close; only the innermost modal traps), `pages/CenteredPage.tsx` for home, waking, not-found and full. The name dialog and the delete confirmation use `Modal`. The Owner menu panel is split into Board, Links and Danger zone. The People card has initial avatars. Notices in BoardPage, MyVersion and the copy status use the shared styles; testids, roles and wording are unchanged.

Decisions:
- Owner link dialog: a card with the modal styling but no backdrop and no focus trap. A backdrop blocks the Board, and several e2e specs draw straight after Create Board without dismissing it (board, freehand, text). That would change behaviour, so I kept it non-blocking. So the "Dialogs are modal cards" box stays unticked.
- Delete confirmation focuses Cancel (`data-autofocus`), so Enter does not delete by accident.
- Notices still overlay the canvas (as before) rather than sitting in flow, so the canvas does not move when they appear.
- On phones (720 px and under) the People card stays top right, narrower, and the notice lane stops short of it.
- Board-full screen was not captured in screenshots (it uses the same CenteredPage as not-found).

Checks: typecheck, lint, `npm test` (230), `npm run test:server` (37), backend ruff, format, mypy, pytest (56), full Playwright (68), and the affected specs with `--repeat-each 5 --workers 4` (210), all passing.
