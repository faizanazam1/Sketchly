# 02: Board header and tool bar

**What to build:** Rework the Board page's chrome into the two fixed-height bars from the spec's layout. The header: the "Sketchly" wordmark (links to `/`), the connection status as a small coloured dot plus its label (success for connected, warning for connecting, muted for offline), and on the right Copy Edit link, Copy View link and the Owner menu toggle. The tool bar: tools as icon buttons with the active tool shown in `--color-accent` on `--color-accent-soft`; a divider; undo, redo and delete as icon buttons; a divider; the style controls (stroke, fill and sticky colours as round 20 px swatches with a ring on the selected one, width and font size as segmented controls, front and back as icon buttons) shown compactly; and an "Export" button that opens a popover holding format, background, scale and the download button. Under 720 px the tool bar scrolls horizontally and the header's link buttons show icons only. The bars keep their height whatever is loaded, so the canvas never moves after connecting. The same `Toolbar` is used by the Conflict lab; it must still work there (ticket 04 styles the lab around it).

**Blocked by:** 01 (Design foundations)

**Status:** ready-for-agent

- [x] Header and tool bar match the spec's layout at 1440×900 and at 390×844, checked in screenshots
- [x] Every tool, undo, redo, delete, swatch and segmented option keeps its `data-testid` and accessible name; icon buttons show "Name (Shortcut)" as a tooltip
- [x] The active tool and selected swatch or width are visibly marked, and announced (`aria-pressed` or `aria-checked`)
- [x] Export controls live in a popover that closes on Escape and outside click; export output is unchanged
- [x] A Playwright test asserts the canvas's bounding box is the same before and after the page connects
- [x] All tests pass; specs changed only to open the Export popover where needed

## Comments

Built the header (wordmark linking to `/`, connection dot and label, Copy links, Owner toggle) and the tool bar
as one 44 px row: tools, undo/redo/delete, then the style controls and Export, which scrolls sideways under 720 px.
Icons are lucide at 18 px. Icon buttons keep their names as `aria-label` with "Name (Shortcut)" tooltips.
Swatches are 20 px rings with a 32 px hit area. Width and font size are segmented controls.

Decisions:
- Export is a button that opens a fixed-position popover, rendered in a portal so the scrolling tool bar cannot clip it.
  It closes on Escape (focus returns to the button) and on an outside click. Specs open it with `openExport` in `e2e/support.ts`.
- The style controls and Export are rendered inside `Toolbar` (as children), so the Board's single row scrolls as one.
  The Conflict lab's Toolbar is unchanged in use; its tool bar scrolls if a panel is narrower than its buttons.
- Owner menu panel is anchored to the right edge of its toggle (`right: 0`), because the toggle now sits at the right end
  of the header. Its contents are untouched.
- The copy status text is hidden under 720 px to keep the phone header on one line.
- Test change: `box selection, delete and undo` now uses the `createBoard` helper for setup. The Owner link dialog was
  left open and covered the top of the canvas, which moved up with the new header height. Assertions are unchanged.
- New Playwright test: the canvas bounding box is the same when the page is first shown and after it connects.


Review follow-up: tool buttons (tools, undo, redo, delete, front, back) are ghosts at rest, with the accent
pressed state. The Owner toggle shows a ChevronDown icon (its accessible name is now "Owner", or "Owner (locked)",
with the glyph no longer in the text). On a successful copy the link button shows a check for 1.5 s; on phone the
status text stays in the page as a visually hidden polite live region.
