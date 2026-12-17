import { boxBetween } from '../board/geometry'
import type { Point, ShapeKind } from '../board/types'
import { type Gesture, type Overlay, type ToolContext, type ToolDefinition } from './types'

/** Smallest side, in Board units, that counts as a shape; smaller gestures are ignored. */
const MIN_SIZE = 1

class BoxDrawingGesture implements Gesture {
  private current: Point

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
    private readonly kind: ShapeKind,
  ) {
    this.current = origin
  }

  move(point: Point): void {
    this.current = point
  }

  /** Commit the Shape if it has area. The Preview is local and never written. */
  release(point: Point): void {
    this.current = point
    const box = boxBetween(this.origin, point)
    if (box.width < MIN_SIZE || box.height < MIN_SIZE) return
    this.context.board.createShape({ kind: this.kind, ...box, ...this.context.newShapeStyle })
  }

  cancel(): void {
    // Nothing was written, so there is nothing to undo.
  }

  get overlay(): Overlay {
    return { geometry: new Map(), outline: boxBetween(this.origin, this.current) }
  }
}

/** A tool that drags out a box and commits one Shape of the given kind on release. */
export function boxDrawingTool<Id extends string>(options: {
  id: Id
  label: string
  shortcut: string
  kind: Extract<ShapeKind, 'rectangle' | 'ellipse'>
}): ToolDefinition<Id> {
  return {
    id: options.id,
    label: options.label,
    shortcut: options.shortcut,
    showsSelection: false,
    start: (context, point) => new BoxDrawingGesture(context, point, options.kind),
  }
}
