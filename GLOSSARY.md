# Sketchly

A small real-time collaborative whiteboard where a handful of people draw on the same Board at once, online or offline, and always end up seeing the same result.

## Boards and people

**Board**:
The single drawing surface that a link opens. It is the top-level unit; nothing contains Boards.
_Avoid_: workspace, room, document, canvas, file

**Edit link**:
A secret link that lets anyone holding it open a Board and change it.
_Avoid_: share link, invite link

**View link**:
A secret link that lets anyone holding it open a Board and watch it, without changing it.
_Avoid_: read-only link, share link

**Owner link**:
A secret link given only to whoever created a Board. Holding it makes you the Owner.
_Avoid_: admin link, creator link

**Owner**:
Whoever holds a Board's Owner link. Only the Owner can lock, unlock or delete the Board, or replace or set expiry on its Edit and View links.
_Avoid_: creator, admin, host

**Locked Board**:
A Board its Owner has frozen so nobody can change it until the Owner unlocks it. Participants can still open and watch it.
_Avoid_: finished, archived, read-only board

**Participant**:
One open Board in one browser tab, through either an Edit or a View link. The same person with two tabs open is two Participants.
_Avoid_: user, collaborator, client, peer, person

**Editor**:
A Participant who opened the Board through its Edit link.

**Viewer**:
A Participant who opened the Board through its View link.

## Drawing

**Shape**:
Anything drawn on a Board: rectangle, ellipse, arrow, freehand stroke, text or sticky note.
_Avoid_: element, object, item, node

**Bound arrow**:
An arrow with one or both ends attached to another Shape, so the arrow follows that Shape when it moves or resizes.
_Avoid_: connector, link

**Commit**:
A finished change to a Board, saved and shared with every Participant: a released drag, a completed stroke, a keystroke in a text Shape. Each Commit is one undo step for the Participant who made it.
_Avoid_: save, write, update

**Preview**:
What other Participants see of an action still in progress, such as a stroke being drawn or a Shape being dragged. A Preview is never saved and becomes a Commit or disappears.
_Avoid_: ghost, draft

**Presence**:
The live, never-saved state each Participant shares: cursor, name, colour, selection and Previews.
_Avoid_: awareness, status

## Tooling

**Conflict lab**:
A debug view that runs several simulated Participants over an unreliable simulated network, to show their Boards converging.
_Avoid_: playground, simulator
