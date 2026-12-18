# 02: Board header and tool bar

**What to build:** Rework the Board page's chrome into the two fixed-height bars from the spec's layout. The header: the "Sketchly" wordmark (links to `/`), the connection status as a small coloured dot plus its label (success for connected, warning for connecting, muted for offline), and on the right Copy Edit link, Copy View link and the Owner menu toggle. The tool bar: tools as icon buttons with the active tool shown in `--color-accent` on `--color-accent-soft`; a divider; undo, redo and delete as icon buttons; a divider; the style controls (stroke, fill and sticky colours as round 20 px swatches with a ring on the selected one, width and font size as segmented controls, front and back as icon buttons) shown compactly; and an "Export" button that opens a popover holding format, background, scale and the download button. Under 720 px the tool bar scrolls horizontally and the header's link buttons show icons only. The bars keep their height whatever is loaded, so the canvas never moves after connecting. The same `Toolbar` is used by the Conflict lab; it must still work there (ticket 04 styles the lab around it).

**Blocked by:** 01 (Design foundations)

**Status:** ready-for-agent

- [ ] Header and tool bar match the spec's layout at 1440×900 and at 390×844, checked in screenshots
- [ ] Every tool, undo, redo, delete, swatch and segmented option keeps its `data-testid` and accessible name; icon buttons show "Name (Shortcut)" as a tooltip
- [ ] The active tool and selected swatch or width are visibly marked, and announced (`aria-pressed` or `aria-checked`)
- [ ] Export controls live in a popover that closes on Escape and outside click; export output is unchanged
- [ ] A Playwright test asserts the canvas's bounding box is the same before and after the page connects
- [ ] All tests pass; specs changed only to open the Export popover where needed
