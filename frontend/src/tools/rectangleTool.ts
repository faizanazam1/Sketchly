import { boxBetween } from '../board/geometry'
import type { Point } from '../board/types'
import { type Gesture, type Overlay, type ToolContext, type ToolDefinition } from './types'

/** Smallest side, in Board units, that counts as a rectangle; smaller gestures are ignored. */
const MIN_SIZE = 1

class RectangleGesture implements Gesture {
  private current: Point

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
  ) {
    this.current = origin
  }

  move(point: Point): void {
    this.current = point
  }

  /** Commit the rectangle if it has area. The Preview is local and never written. */
  release(point: Point): void {
    this.current = point
    const box = boxBetween(this.origin, point)
    if (box.width < MIN_SIZE || box.height < MIN_SIZE) return
    this.context.board.createShape({ kind: 'rectangle', ...box })
  }

  cancel(): void {
    // Nothing was written, so there is nothing to undo.
  }

  get overlay(): Overlay {
    return { geometry: new Map(), outline: boxBetween(this.origin, this.current) }
  }
}

export const rectangleTool: ToolDefinition<'rectangle'> = {
  id: 'rectangle',
  label: 'Rectangle',
  shortcut: 'r',
  showsSelection: false,
  start: (context, point) => new RectangleGesture(context, point),
}
