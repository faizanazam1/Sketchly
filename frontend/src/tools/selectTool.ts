import type { ArrowShape, Box, Point, Shape } from '../board/types'
import { boxBetween, unionBoxes } from '../board/geometry'
import { resolveArrowEnds, type StoredArrowEnd } from '../board/arrows'
import type { ArrowEndName } from '../board/BoardModel'
import { HANDLE_REACH, handleAt, resizeBox, scaleBox, type HandleId } from '../canvas/handles'
import { attachTargetAt, endAt, targetLookup } from './arrowEnds'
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

/**
 * Drag one end of the selected arrow. The end follows the pointer; over a Shape it previews
 * attaching to it. Releasing writes that end once (attach, detach or move).
 */
class ArrowEndGesture implements Gesture {
  private current: Point
  private moved = false

  constructor(
    private readonly context: ToolContext,
    private readonly arrow: ArrowShape,
    private readonly which: ArrowEndName,
    origin: Point,
  ) {
    this.current = origin
  }

  move(point: Point): void {
    this.current = point
    this.moved = true
  }

  release(point: Point): void {
    this.current = point
    if (!this.moved) return
    this.context.board.setArrowEnd(this.arrow.id, this.which, endAt(this.context.board, point, this.context.unitsPerPixel))
  }

  cancel(): void {
    this.moved = false
  }

  get overlay(): Overlay {
    const { board, unitsPerPixel } = this.context
    const end = endAt(board, this.current, unitsPerPixel)
    // The other end is previewed at its drawn position; the committed value uses its attach point.
    const other = this.which === 'start' ? this.arrow.end : this.arrow.start
    const free: StoredArrowEnd = { type: 'free', x: other.x, y: other.y }
    const drawn =
      this.which === 'start'
        ? resolveArrowEnds(end, free, targetLookup(board))
        : resolveArrowEnds(free, end, targetLookup(board))
    return {
      geometry: new Map(),
      outline: null,
      highlightId: attachTargetAt(board, this.current, unitsPerPixel)?.id,
      arrowPreview: { id: this.arrow.id, start: drawn.start, end: drawn.end },
    }
  }
}

/** The arrow end whose handle is under the point, if any. `reach` is in Board units. */
function arrowEndHandleAt(arrow: ArrowShape, point: Point, reach: number): ArrowEndName | null {
  const toStart = Math.hypot(point.x - arrow.start.x, point.y - arrow.start.y)
  const toEnd = Math.hypot(point.x - arrow.end.x, point.y - arrow.end.y)
  if (Math.min(toStart, toEnd) > reach) return null
  return toStart <= toEnd ? 'start' : 'end'
}

function moveGesture(context: ToolContext, origin: Point, collapseTo: string | null): Gesture {
  return new MoveGesture(context, origin, snapshot(selectedShapes(context)), collapseTo)
}

/**
 * Read-only press: selecting is local, so it still works; nothing here moves, resizes or deletes.
 * A press on a Shape selects it, and a press on empty space starts a selection box.
 */
function startReadOnly(context: ToolContext, point: Point, modifiers: { readonly shift: boolean }): Gesture | null {
  const { board, selection } = context
  const hit = board.shapesAtPoint(point, HIT_TOLERANCE_PX * context.unitsPerPixel)[0]
  if (modifiers.shift) {
    if (!hit) return new MarqueeGesture(context, point, true, selection.list())
    selection.toggle(hit.id)
    return null
  }
  if (!hit) {
    selection.clear()
    return new MarqueeGesture(context, point, false, [])
  }
  selection.set([hit.id])
  return null
}

export const selectTool: ToolDefinition<'select'> = {
  id: 'select',
  label: 'Select',
  shortcut: 'v',
  showsSelection: true,
  start(context, point, modifiers) {
    if (context.readOnly) return startReadOnly(context, point, modifiers)
    const { board, selection } = context

    const selected = selectedShapes(context)
    if (selected.length === 1 && selected[0].kind === 'arrow' && !modifiers.shift) {
      const which = arrowEndHandleAt(selected[0], point, HANDLE_REACH * context.unitsPerPixel)
      if (which) return new ArrowEndGesture(context, selected[0], which, point)
    }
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

