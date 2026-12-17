import { DEFAULT_FONT_SIZE } from '../board/BoardModel'
import { lineHeightOf, TEXT_PADDING } from '../canvas/textLayout'
import { placementTool } from './placement'

/** Width of a new text Shape, in Board units. Its height is one line plus padding. */
const TEXT_WIDTH = 240

/** Text (T): a click places a text Shape and opens its editor. */
export const textTool = placementTool({
  id: 'text',
  label: 'Text',
  shortcut: 't',
  size: { width: TEXT_WIDTH, height: lineHeightOf(DEFAULT_FONT_SIZE) + 2 * TEXT_PADDING },
  input: (box, context) => ({
    kind: 'text',
    ...box,
    ...context.newShapeStyle,
  }),
})
