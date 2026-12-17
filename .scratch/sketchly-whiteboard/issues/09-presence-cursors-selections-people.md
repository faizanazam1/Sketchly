# 09: Presence: names, cursors, selections, people list

**What to build:** Participants pick a display name the first time they open a Board, get an automatically assigned colour, and both are remembered in the browser and can be changed later. Through Presence (the Yjs awareness protocol), each Participant sees the others' cursors labelled with name and colour, their selections outlined in their colour, and a list of who has the Board open. Each tab is its own Participant. Cursor updates are throttled to about 30 Hz.

**Blocked by:** 04 (Select, move, resize, delete and undo)

**Status:** ready-for-agent

- [ ] First visit prompts for a name; name and colour persist in the browser and can be edited
- [ ] Other Participants' cursors appear labelled, in their colour, in Board coordinates (correct under different zoom levels)
- [ ] Other Participants' selections are outlined in their colour
- [ ] A people list shows everyone with the Board open, one entry per tab
- [ ] Presence updates are throttled to about 30 Hz
- [ ] Playwright: tab B sees tab A's cursor and selection
