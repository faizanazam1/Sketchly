import { DEFAULT_STYLE } from '../board/BoardModel'
import { boxBetween } from '../board/geometry'
import type { GeoKind, GeoShape, Point } from '../board/types'
import { type Gesture, type Overlay, type ToolContext, type ToolDefinition } from './types'

/** Smallest side, in Board units, that counts as a shape; smaller gestures are ignored. */
const MIN_SIZE = 1

/** ID of the Shape being drawn. It is local and never written, so it never meets a real ID. */
export const DRAFT_ID = 'draft'

class BoxDrawingGesture implements Gesture {
  private current: Point

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
    private readonly kind: GeoKind,
  ) {
    this.current = origin
  }

  move(point: Point): void {
    this.current = point
  }

  /** Commit the Shape if it has area. The draft is local and never written. */
  release(point: Point): void {
    this.current = point
    const box = boxBetween(this.origin, point)
    if (box.width < MIN_SIZE || box.height < MIN_SIZE) return
    this.context.board.createShape({ kind: this.kind, ...box, ...this.style() })
  }

  cancel(): void {
    // Nothing was written, so there is nothing to undo.
  }

  /** The style the Shape will be committed with: the Style panel's choice over the Board defaults. */
  private style() {
    const chosen = this.context.newShapeStyle
    return {
      strokeColor: chosen.strokeColor ?? DEFAULT_STYLE.strokeColor,
      fillColor: chosen.fillColor ?? DEFAULT_STYLE.fillColor,
      strokeWidth: chosen.strokeWidth ?? DEFAULT_STYLE.strokeWidth,
    }
  }

  /** The Shape as it will look, at the box dragged so far. */
  get overlay(): Overlay {
    const draft: GeoShape = { id: DRAFT_ID, kind: this.kind, order: '', ...boxBetween(this.origin, this.current), ...this.style() }
    return { geometry: new Map(), outline: null, draft }
  }
}

/** A tool that drags out a box and commits one geometric Shape of the given kind on release. */
export function boxDrawingTool<Id extends string>(options: {
  id: Id
  label: string
  shortcut: string
  kind: GeoKind
}): ToolDefinition<Id> {
  return {
    id: options.id,
    label: options.label,
    shortcut: options.shortcut,
    showsSelection: false,
    start: (context, point) => new BoxDrawingGesture(context, point, options.kind),
  }
}
