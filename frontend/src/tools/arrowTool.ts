import { DEFAULT_STYLE } from '../board/BoardModel'
import { resolveArrowEnds, type StoredArrowEnd } from '../board/arrows'
import type { Arrowheads, Point } from '../board/types'
import { attachTargetAt, endAt, targetLookup } from './arrowEnds'
import {
  type ArrowDraftStyle,
  type Gesture,
  type Overlay,
  type PointerSample,
  type ToolContext,
  type ToolDefinition,
} from './types'

/** Shortest arrow, in Board units, that is committed. A press and release in place draws nothing. */
const MIN_LENGTH = 1

/**
 * Draws a straight arrow, or a line (an arrow with no heads). The start end is fixed by the press
 * (bound if the press is on a Shape),
 * the end follows the pointer and is bound if the pointer is over a Shape on release.
 * One Commit on release.
 */
class ArrowGesture implements Gesture {
  private current: Point

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
    private readonly start: StoredArrowEnd,
    private readonly heads: (context: ToolContext) => Arrowheads,
  ) {
    this.current = origin
  }

  move(point: PointerSample): void {
    this.current = point
  }

  release(point: PointerSample): void {
    this.current = point
    if (Math.hypot(point.x - this.origin.x, point.y - this.origin.y) < MIN_LENGTH) return
    const end = endAt(this.context.board, point, this.context.unitsPerPixel)
    this.context.board.createArrow({ start: this.start, end, ...this.context.newShapeStyle, ...this.style() })
  }

  /** The style the arrow will be committed with. */
  private style(): ArrowDraftStyle {
    const chosen = this.context.newShapeStyle
    return {
      strokeColor: chosen.strokeColor ?? DEFAULT_STYLE.strokeColor,
      strokeWidth: chosen.strokeWidth ?? DEFAULT_STYLE.strokeWidth,
      arrowheads: this.heads(this.context),
    }
  }

  cancel(): void {
    // Nothing was written, so there is nothing to undo.
  }

  get overlay(): Overlay {
    const board = this.context.board
    const drawn = resolveArrowEnds(this.start, endAt(board, this.current, this.context.unitsPerPixel), targetLookup(board))
    return {
      geometry: new Map(),
      outline: null,
      highlightId: attachTargetAt(board, this.current, this.context.unitsPerPixel)?.id,
      arrowPreview: { id: null, start: drawn.start, end: drawn.end, style: this.style() },
    }
  }
}

/** A tool that draws arrows with the heads `heads` gives for the current style choice. */
function connectorTool<Id extends string>(options: {
  id: Id
  label: string
  shortcut: string
  heads: (context: ToolContext) => Arrowheads
}): ToolDefinition<Id> {
  return {
    id: options.id,
    label: options.label,
    shortcut: options.shortcut,
    showsSelection: false,
    start: (context, point) =>
      new ArrowGesture(context, point, endAt(context.board, point, context.unitsPerPixel), options.heads),
  }
}

/**
 * Arrow is A. It has a head at its end, or at both ends when that was the last arrowhead choice in
 * the Style panel. A choice of none applies to the Line tool's lines, not to new arrows.
 */
export const arrowTool = connectorTool({
  id: 'arrow',
  label: 'Arrow',
  shortcut: 'a',
  heads: (context) => (context.newShapeStyle.arrowheads === 'both' ? 'both' : 'end'),
})

/** Line is L: an arrow without heads. It binds to Shapes like an arrow does. */
export const lineTool = connectorTool({
  id: 'line',
  label: 'Line',
  shortcut: 'l',
  heads: () => 'none',
})
