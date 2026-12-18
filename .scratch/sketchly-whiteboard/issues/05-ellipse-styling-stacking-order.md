# 05: Ellipse, styling and stacking order

**What to build:** Editors can draw ellipses, change the stroke colour, fill colour and stroke width of Shapes, and bring Shapes to the front or send them to the back. Stacking order uses a fractional-index key per Shape, with equal keys from concurrent changes ordered by Shape ID, so concurrent reorders converge like any other property edit. The toolbar supports tool switching by click and keyboard shortcut.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [x] Ellipse tool draws ellipses that sync to other tabs
- [x] Stroke colour, fill colour and stroke width can be changed for the selection, and sync
- [x] Bring to front and send to back work and sync
- [x] The convergence property test includes reorders and asserts identical stacking order on every copy
- [x] Tools can be switched from the toolbar and with keyboard shortcuts

## Comments

Built: ellipse kind and tool (`O`), Style panel (`src/ui/StylePanel.tsx`: stroke and fill palettes, width presets, Front and Back buttons), and `bringToFront` / `sendToBack` in the Board model.

Decisions:
- Ellipses are hit-tested on their outline and interior (`shapeContainsPoint` in `board/geometry.ts`), so an unfilled ellipse is selected by clicking inside it. Box selection still uses the box.
- Stacking keys: front keys are generated above the current maximum and back keys below the current minimum, via `generateNKeysBetween`, so the selection keeps its relative order. Concurrent reorders that pick equal keys are ordered by Shape ID.
- Stacking shortcuts match the physical key (`event.code`): Ctrl/Cmd+Shift+] and Ctrl/Cmd+Shift+[ (also plain ] and [) bring to front and send to back.
- New Shapes take the last style chosen in the Style panel (`BoardView.applyStyle`, held locally and passed to tools through `ToolContext.newShapeStyle`).
- The Style panel's height is always reserved. Showing it on selection shifted the canvas mid-click, and the pointer-up then moved the Shape by the shift. An e2e test guards this.
