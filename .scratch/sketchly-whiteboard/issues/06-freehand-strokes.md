# 06: Freehand strokes

**What to build:** Editors can draw smooth freehand strokes that respond to pen pressure where available, drawn with perfect-freehand. Points are rounded and saved as one value, once, on pointer release, and never edited afterwards.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] Freehand tool draws smooth strokes; pen pressure changes thickness where the device reports it
- [ ] A stroke is one Commit on release and one undo step
- [ ] Stored points are rounded and include pressure
- [ ] Strokes sync to other tabs and survive reload
