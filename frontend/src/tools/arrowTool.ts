import { resolveArrowEnds, type StoredArrowEnd } from '../board/arrows'
import type { Point } from '../board/types'
import { attachTargetAt, endAt, targetLookup } from './arrowEnds'
import { type Gesture, type Overlay, type PointerSample, type ToolContext, type ToolDefinition } from './types'

/** Shortest arrow, in Board units, that is committed. A press and release in place draws nothing. */
const MIN_LENGTH = 1

/**
 * Draws a straight arrow. The start end is fixed by the press (bound if the press is on a Shape),
 * the end follows the pointer and is bound if the pointer is over a Shape on release.
 * One Commit on release.
 */
class ArrowGesture implements Gesture {
  private current: Point

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
    private readonly start: StoredArrowEnd,
  ) {
    this.current = origin
  }

  move(point: PointerSample): void {
    this.current = point
  }

  release(point: PointerSample): void {
    this.current = point
    if (Math.hypot(point.x - this.origin.x, point.y - this.origin.y) < MIN_LENGTH) return
    this.context.board.createArrow({ start: this.start, end: endAt(this.context.board, point, this.context.unitsPerPixel), ...this.context.newShapeStyle })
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
      arrowPreview: { id: null, start: drawn.start, end: drawn.end },
    }
  }
}

/** Arrow is A. */
export const arrowTool: ToolDefinition<'arrow'> = {
  id: 'arrow',
  label: 'Arrow',
  shortcut: 'a',
  showsSelection: false,
  start: (context, point) => new ArrowGesture(context, point, endAt(context.board, point, context.unitsPerPixel)),
}
