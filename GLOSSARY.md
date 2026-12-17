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

**Participant**:
A person who currently has a Board open, through either kind of link.
_Avoid_: user, collaborator, client, peer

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

## Tooling

**Conflict lab**:
A debug view that runs several simulated Participants over an unreliable simulated network, to show their Boards converging.
_Avoid_: playground, simulator
