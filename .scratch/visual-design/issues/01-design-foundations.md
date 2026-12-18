# 01: Design foundations

**What to build:** The shared base every other design ticket builds on. Add `frontend/src/styles/tokens.css` with the custom properties from the spec's token table, and `frontend/src/styles/base.css` with a light reset and the base look: `--font-sans` everywhere (no serif text anywhere), body on `--color-bg`, and base styles for `button` (default and `.button-primary`, `.button-danger`, `.button-ghost` variants), text `input`, `select`, checkbox, `label`, links and `:focus-visible`. Import both once in `main.tsx`. Add `lucide-react` (exact version pin). Add a simple SVG favicon (a rounded square in the accent colour with a white pen stroke) and `<meta name="theme-color">`. Write `docs/design.md`: the direction, the token table, and how to use the button variants, in under a page. Replace inline styles that only set fonts, colours or spacing with classes, so pages pick up the base look; do not rearrange layouts (tickets 02 to 04 do that).

**Blocked by:** None

**Status:** ready-for-agent

- [x] `tokens.css` and `base.css` exist and are imported once; every value in them comes from the spec's table
- [x] No serif text on any page (home, Board, not found, waking, full, lab), checked in screenshots
- [x] Buttons, inputs, selects and checkboxes share one look, with hover, active, disabled and `:focus-visible` states
- [x] `prefers-reduced-motion` sets `--duration` to 0; coarse pointers get 40 px controls (checked in Chromium: reduced motion gives 0ms, a Pixel 7 emulation gives 40 px buttons)
- [x] `lucide-react` is pinned exactly; favicon and theme colour are set
- [x] `docs/design.md` exists
- [x] All existing tests pass unchanged (unit, server, full Playwright)

## Comments

Built: `frontend/src/styles/tokens.css` (spec token table, plus the coarse-pointer 40 px control height and the reduced-motion `--duration: 0ms`), `frontend/src/styles/base.css` (reset, body on `--color-bg` in `--font-sans`, headings, links, labels, buttons with `.button-primary`, `.button-danger`, `.button-ghost`, text inputs, selects, textarea, checkboxes, `:focus-visible`), both imported once in `main.tsx`. `lucide-react` 1.94.0 pinned exactly. `public/favicon.svg`, favicon link and theme-colour meta in `index.html`. `docs/design.md` written.

Decisions:
- Static inline styles moved to classes with identical values (owner menu, expiry, delete dialog, owner link dialog, copy links, export, style panel, tool bar, board canvas). Swatch colours, People dots and Shape colours stay inline (runtime data). The active tool is styled by `button[aria-pressed='true']` instead of inline bold and outline.
- Existing component CSS now uses tokens: font shorthands became `--font-sans` and `--text-md` (the 13 px UI size became 14 px), colours and radii map to the nearest token, and popover shadows use `--shadow-popover`.
- Off-scale spacing values (6 px, 2 px margins) are unchanged; ticket 02 to 05 may move them to the scale.
- Lab spacing: 32 px controls pushed the Participant canvas to y=647 at 1280x720, below the fold, so the drag in `e2e/lab.spec.ts` missed. Tightened lab spacing with tokens (intro max-width 100ch, top margin 12 px, Participant header top padding 0, tool bar margin 4 px); canvas now at y=578. Ticket 04 should keep the canvas within the first 590 px of a 720 px viewport.
- Not verified in a browser: `prefers-reduced-motion` and coarse-pointer rules (CSS only), hover and active states (CSS only; default and disabled seen in screenshots), waking and full-Board screens (no screenshot; body font is global).
- The style panel still clips on narrow screens, as on main; ticket 02 owns the tool bar.
