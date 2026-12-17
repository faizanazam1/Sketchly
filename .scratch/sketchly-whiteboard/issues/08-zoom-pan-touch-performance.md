# 08: Zoom, pan, touch and performance

**What to build:** Participants can zoom with the wheel or a pinch and pan with a modifier-drag or two fingers. The camera is local and never shared. Mouse, touch and pen all work through the browser's unified pointer events. The renderer redraws only the regions that changed, so drawing stays smooth on Boards with thousands of Shapes.

**Blocked by:** 02 (Tracer bullet: a rectangle drawn in one tab appears in another)

**Status:** ready-for-agent

- [ ] Wheel and pinch zoom, modifier-drag and two-finger pan work
- [ ] One Participant's zoom/pan doesn't affect anyone else's view
- [ ] Drawing and selecting work with touch and pen
- [ ] Only changed regions are redrawn
- [ ] A Board with 10,000 rectangles stays responsive when moving a Shape (documented manual check with numbers)
