# 05: Ellipse, styling and stacking order

**What to build:** Editors can draw ellipses, change the stroke colour, fill colour and stroke width of Shapes, and bring Shapes to the front or send them to the back. Stacking order uses a fractional-index key per Shape, with equal keys from concurrent changes ordered by Shape ID, so concurrent reorders converge like any other property edit. The toolbar supports tool switching by click and keyboard shortcut.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] Ellipse tool draws ellipses that sync to other tabs
- [ ] Stroke colour, fill colour and stroke width can be changed for the selection, and sync
- [ ] Bring to front and send to back work and sync
- [ ] The convergence property test includes reorders and asserts identical stacking order on every copy
- [ ] Tools can be switched from the toolbar and with keyboard shortcuts
