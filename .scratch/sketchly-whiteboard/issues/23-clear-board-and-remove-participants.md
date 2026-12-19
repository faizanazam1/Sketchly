# 23: Clear board and removing Participants

**What to build:** A Clear button in the toolbar. The Owner chooses between clearing their own work and the entire Board; an Editor confirms clearing their own work, which is all they can clear. Viewers have no Clear button. The Owner can remove any other Participant from the people list: that browser is disconnected and kept out through every link until the Owner lets removed people back in from the Owner menu.

**Blocked by:** 18 (Owner link actions)

**Status:** done

- [x] Every new Shape records the Browser ID that drew it, and the author syncs to other tabs
- [x] An Editor's Clear asks for confirmation and removes only their own Shapes, in one Commit that one Undo restores
- [x] The Owner's Clear offers "Clear my work" and "Clear entire Board"
- [x] The Owner removes a Participant after a confirmation that names the limit (another browser can still join; replace the link to shut it off)
- [x] A removed browser sees "The Owner removed you from this Board." on every open tab and after a reload, through any link
- [x] The Owner's own tabs and the Owner link cannot be removed
- [x] The Owner menu shows how many browsers are removed and can let them back in
- [x] Decision recorded in ADR 0006

## Comments
