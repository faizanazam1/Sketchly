import type { BoardModel } from '../board/BoardModel'
import { clamp01, type StoredArrowEnd, type TargetOf } from '../board/arrows'
import type { Shape } from '../board/types'

/** How far outside a Shape's outline a pointer still attaches an arrow end, in CSS pixels. */
export const ATTACH_TOLERANCE_PX = 4

/**
 * The Shape an arrow end would attach to at this point: the topmost Shape that is not an arrow.
 * `unitsPerPixel` converts the CSS-pixel tolerance into Board units at the current zoom.
 */
export function attachTargetAt(
  board: BoardModel,
  point: { x: number; y: number },
  unitsPerPixel: number,
): Shape | undefined {
  return board
    .shapesAtPoint(point, ATTACH_TOLERANCE_PX * unitsPerPixel)
    .find((shape) => shape.kind !== 'arrow')
}

/** The end a pointer release or press at this point writes: bound to the target under it, or free. */
export function endAt(board: BoardModel, point: { x: number; y: number }, unitsPerPixel: number): StoredArrowEnd {
  const target = attachTargetAt(board, point, unitsPerPixel)
  if (!target) return { type: 'free', x: point.x, y: point.y }
  return {
    type: 'bound',
    shapeId: target.id,
    ax: attachFraction(point.x, target.x, target.width),
    ay: attachFraction(point.y, target.y, target.height),
    x: point.x,
    y: point.y,
  }
}

/** Lookup for previews: a live Shape by ID, never an arrow (arrows cannot be bound to). */
export function targetLookup(board: BoardModel): TargetOf {
  return (id) => {
    const shape = board.getShape(id)
    return shape && shape.kind !== 'arrow' ? shape : undefined
  }
}

function attachFraction(at: number, origin: number, size: number): number {
  return size > 0 ? clamp01((at - origin) / size) : 0.5
}
