# 01: Design foundations

**What to build:** The shared base every other design ticket builds on. Add `frontend/src/styles/tokens.css` with the custom properties from the spec's token table, and `frontend/src/styles/base.css` with a light reset and the base look: `--font-sans` everywhere (no serif text anywhere), body on `--color-bg`, and base styles for `button` (default and `.button-primary`, `.button-danger`, `.button-ghost` variants), text `input`, `select`, checkbox, `label`, links and `:focus-visible`. Import both once in `main.tsx`. Add `lucide-react` (exact version pin). Add a simple SVG favicon (a rounded square in the accent colour with a white pen stroke) and `<meta name="theme-color">`. Write `docs/design.md`: the direction, the token table, and how to use the button variants, in under a page. Replace inline styles that only set fonts, colours or spacing with classes, so pages pick up the base look; do not rearrange layouts (tickets 02 to 04 do that).

**Blocked by:** None

**Status:** ready-for-agent

- [ ] `tokens.css` and `base.css` exist and are imported once; every value in them comes from the spec's table
- [ ] No serif text on any page (home, Board, not found, waking, full, lab), checked in screenshots
- [ ] Buttons, inputs, selects and checkboxes share one look, with hover, active, disabled and `:focus-visible` states
- [ ] `prefers-reduced-motion` sets `--duration` to 0; coarse pointers get 40 px controls
- [ ] `lucide-react` is pinned exactly; favicon and theme colour are set
- [ ] `docs/design.md` exists
- [ ] All existing tests pass unchanged (unit, server, full Playwright)
