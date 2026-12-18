# 07: Text and sticky notes

**What to build:** Editors can place text Shapes and sticky notes, and double-click to edit their text in a text box positioned over the canvas. The text is a character-level shared text, so two people typing in the same note at once both keep their characters. Typing writes on each keystroke rather than on release. Font size can be set for both, and sticky notes have their own colour.

**Blocked by:** 04 (Select, move, resize, delete and undo)

**Status:** ready-for-agent

- [x] Text and sticky note tools place Shapes; double-click opens the text box over the canvas
- [x] Typing syncs to other tabs as you type
- [x] Board model test: two Participants typing concurrently into one sticky note both keep all their characters
- [x] Font size and sticky note colour can be changed and sync
- [x] The convergence property test includes text edits

## Comments

Built: text and sticky Shapes in the Board model (`Y.Text` under `text` in the Shape's map; `insertText` and `deleteText` each one Commit; `updateShapes` takes `fontSize` and `stickyColor`, applied only to kinds that have them). Tools `tools/textTool.ts` (T) and `tools/stickyTool.ts` (S) place a Shape, select it and open its editor. `canvas/TextEditor.ts` is the HTML text box over the canvas: each input event becomes deleteText and insertText (minimal prefix/suffix diff), remote changes are written back with the caret mapped through the same diff, and Escape, blur or pressing the canvas closes it. Double-click with the select tool reopens it. Empty text Shapes are deleted in one Commit when the editor closes. The renderer wraps text to the box width and skips the text of the Shape being edited.

Decisions:
- Replacing a selection while typing is two Commits (deleteText then insertText), so it takes two undo steps.
- An emptied text Shape is deleted on close, including one whose text was erased after typing, to avoid invisible leftover boxes.
- `boardToScreenBox` is the identity for now, so the camera (ticket 08) plugs in there and must also scale the font size.
- Ctrl/Cmd+Z and Y inside the editor call the Board model's undo and redo, not the browser's textarea undo.

