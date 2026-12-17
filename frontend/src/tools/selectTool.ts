import type { Box, Point, Shape } from '../board/types'
import { boxBetween, unionBoxes } from '../board/geometry'
import { HANDLE_REACH, handleAt, resizeBox, scaleBox, type HandleId } from '../canvas/handles'
import { EMPTY_OVERLAY, type Gesture, type Overlay, type ToolContext, type ToolDefinition } from './types'

/** How far from a Shape's box a press still hits it, in CSS pixels. */
const HIT_TOLERANCE_PX = 4

/** The Shapes selected at press time, with their geometry then. */
type Starts = ReadonlyMap<string, Box>

function snapshot(shapes: readonly Shape[]): Map<string, Box> {
  return new Map(shapes.map((shape) => [shape.id, { x: shape.x, y: shape.y, width: shape.width, height: shape.height }]))
}

function selectedShapes(context: ToolContext): Shape[] {
  return context.selection
    .list()
    .map((id) => context.board.getShape(id))
    .filter((shape): shape is Shape => shape !== undefined)
}

/**
 * Drag the selection. Releasing commits one transform for all of it. A press and release without
 * movement changes nothing on the Board; if it was on an already selected Shape it narrows the
 * selection to that Shape.
 */
class MoveGesture implements Gesture {
  private dx = 0
  private dy = 0

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
    private readonly starts: Starts,
    private readonly collapseTo: string | null,
  ) {}

  move(point: Point): void {
    this.dx = point.x - this.origin.x
    this.dy = point.y - this.origin.y
  }

  release(point: Point): void {
    this.move(point)
    if (this.dx === 0 && this.dy === 0) {
      if (this.collapseTo) this.context.selection.set([this.collapseTo])
      return
    }
    this.context.board.transformShapes(
      [...this.starts].map(([id, box]) => ({ id, ...box, x: box.x + this.dx, y: box.y + this.dy })),
    )
  }

  cancel(): void {
    this.dx = 0
    this.dy = 0
  }

  get overlay(): Overlay {
    const geometry = new Map<string, Box>()
    for (const [id, box] of this.starts) {
      geometry.set(id, { ...box, x: box.x + this.dx, y: box.y + this.dy })
    }
    return { geometry, outline: null }
  }
}

/** Drag a resize handle of the selection bounding box. Every selected Shape scales with it. */
class ResizeGesture implements Gesture {
  private bounds: Box

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
    private readonly handle: HandleId,
    private readonly startBounds: Box,
    private readonly starts: Starts,
  ) {
    this.bounds = startBounds
  }

  move(point: Point): void {
    this.bounds = resizeBox(this.startBounds, this.handle, point.x - this.origin.x, point.y - this.origin.y)
  }

  release(point: Point): void {
    this.move(point)
    if (this.bounds === this.startBounds) return
    this.context.board.transformShapes(this.scaledGeometry())
  }

  cancel(): void {
    this.bounds = this.startBounds
  }

  get overlay(): Overlay {
    const geometry = new Map<string, Box>()
    for (const [id, box] of this.starts) geometry.set(id, scaleBox(box, this.startBounds, this.bounds))
    return { geometry, outline: null }
  }

  private scaledGeometry() {
    return [...this.starts].map(([id, box]) => ({ id, ...scaleBox(box, this.startBounds, this.bounds) }))
  }
}

/** Drag a selection box on empty space. Releasing selects the Shapes it overlaps. */
class MarqueeGesture implements Gesture {
  private current: Point

  constructor(
    private readonly context: ToolContext,
    private readonly origin: Point,
    private readonly additive: boolean,
    private readonly base: readonly string[],
  ) {
    this.current = origin
  }

  move(point: Point): void {
    this.current = point
  }

  release(point: Point): void {
    this.current = point
    const hits = this.context.board.shapesInRect(boxBetween(this.origin, point)).map((shape) => shape.id)
    this.context.selection.set(this.additive ? [...this.base, ...hits] : hits)
  }

  cancel(): void {
    this.current = this.origin
  }

  get overlay(): Overlay {
    return { geometry: EMPTY_OVERLAY.geometry, outline: boxBetween(this.origin, this.current) }
  }
}

function moveGesture(context: ToolContext, origin: Point, collapseTo: string | null): Gesture {
  return new MoveGesture(context, origin, snapshot(selectedShapes(context)), collapseTo)
}

export const selectTool: ToolDefinition<'select'> = {
  id: 'select',
  label: 'Select',
  shortcut: 'v',
  showsSelection: true,
  start(context, point, modifiers) {
    const { board, selection } = context

    const selected = selectedShapes(context)
    if (selected.length > 0 && !modifiers.shift) {
      const bounds = unionBoxes(selected)
      const handle = handleAt(bounds, point, HANDLE_REACH * context.unitsPerPixel)
      if (handle) return new ResizeGesture(context, point, handle, bounds, snapshot(selected))
    }

    const hit = board.shapesAtPoint(point, HIT_TOLERANCE_PX * context.unitsPerPixel)[0]
    if (modifiers.shift) {
      if (!hit) return new MarqueeGesture(context, point, true, selection.list())
      selection.toggle(hit.id)
      return selection.has(hit.id) ? moveGesture(context, point, null) : null
    }

    if (!hit) {
      selection.clear()
      return new MarqueeGesture(context, point, false, [])
    }
    if (selection.has(hit.id)) return moveGesture(context, point, hit.id)
    selection.set([hit.id])
    return moveGesture(context, point, null)
  },
}

