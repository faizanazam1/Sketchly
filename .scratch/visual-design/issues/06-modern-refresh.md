# 06: Modern refresh

**What to build:** Tickets 01 to 05 gave the app a consistent look, but it still read as old-fashioned: two full-width bars of controls above a flat canvas. Give it a modern look while keeping it simple and natural. Use Inter as the type family, with softer radii and shadows, an indigo accent and a logo mark. The header becomes borderless, the Board sits in an inset white card, and the tools move into a floating dock at the bottom centre. The style controls become a floating pill above the dock, shown only while something is selected. The home page gets a centred hero on a faint dot grid. Notices, dialogs, the Owner menu, the People card and the Owner link card (now a toast) share the refreshed look. The direction, tokens and layout are in `spec.md`.

**Blocked by:** 01, 02, 03, 04, 05

**Status:** done (built by the lead directly)

- [x] Tokens, base styles, `docs/design.md` and `spec.md` describe the refreshed look
- [x] Board page: borderless header, inset Board card, floating tool dock, contextual style pill, notices at top centre, Owner link toast at bottom right; the Export popover opens upwards from the dock
- [x] Home, waking, not-found and Board-full pages, dialogs, the Owner menu, notices and the lab use the refreshed look
- [x] Desktop (1440×900) and phone (390×844) screenshots checked
- [x] Every data-testid and accessible name kept; no e2e spec changed
- [x] All tests pass, and CI is green
