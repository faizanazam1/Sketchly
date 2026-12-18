import { placementTool } from './placement'

/** Sticky notes are a fixed square. */
const STICKY_SIZE = 200

/** Sticky note (S): a click places a sticky note and opens its editor. */
export const stickyTool = placementTool({
  id: 'sticky',
  label: 'Sticky',
  shortcut: 's',
  size: { width: STICKY_SIZE, height: STICKY_SIZE },
  input: (box, context) => ({
    kind: 'sticky',
    ...box,
    ...context.newShapeStyle,
  }),
})
