import type { Box, Point } from '../board/types'

/** Resize handles around a selection box: corners and edge midpoints. */
export const HANDLE_IDS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type HandleId = (typeof HANDLE_IDS)[number]

/** Side of a drawn handle, in CSS pixels. Drawn at constant screen size whatever the zoom. */
export const HANDLE_SIZE = 8
/** How far from a handle's centre a press still counts as hitting it, in CSS pixels. */
export const HANDLE_REACH = HANDLE_SIZE / 2 + 2

/** Smallest width or height a resize can produce. */
const MIN_SIZE = 1

export function handlePoints(box: Box): Record<HandleId, Point> {
  const left = box.x
  const right = box.x + box.width
  const top = box.y
  const bottom = box.y + box.height
  const midX = box.x + box.width / 2
  const midY = box.y + box.height / 2
  return {
    nw: { x: left, y: top },
    n: { x: midX, y: top },
    ne: { x: right, y: top },
    e: { x: right, y: midY },
    se: { x: right, y: bottom },
    s: { x: midX, y: bottom },
    sw: { x: left, y: bottom },
    w: { x: left, y: midY },
  }
}

/** The handle whose square (side `2 * reach`) contains the point, if any. */
export function handleAt(box: Box, point: Point, reach = HANDLE_REACH): HandleId | null {
  const points = handlePoints(box)
  for (const id of HANDLE_IDS) {
    const handle = points[id]
    if (Math.abs(point.x - handle.x) <= reach && Math.abs(point.y - handle.y) <= reach) return id
  }
  return null
}

/**
 * The box after dragging `handle` by (dx, dy). The opposite edges stay fixed. A box never
 * flips or shrinks below the minimum size: the dragged edge stops at it.
 */
export function resizeBox(start: Box, handle: HandleId, dx: number, dy: number): Box {
  let left = start.x
  let right = start.x + start.width
  let top = start.y
  let bottom = start.y + start.height
  if (handle.includes('w')) left = Math.min(left + dx, right - MIN_SIZE)
  if (handle.includes('e')) right = Math.max(right + dx, left + MIN_SIZE)
  if (handle.includes('n')) top = Math.min(top + dy, bottom - MIN_SIZE)
  if (handle.includes('s')) bottom = Math.max(bottom + dy, top + MIN_SIZE)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Map a box from the frame `from` into the frame `to`, scaling proportionally. Used to resize
 * several Shapes together when the selection bounding box changes.
 */
export function scaleBox(box: Box, from: Box, to: Box): Box {
  const sx = from.width > 0 ? to.width / from.width : 1
  const sy = from.height > 0 ? to.height / from.height : 1
  return {
    x: to.x + (box.x - from.x) * sx,
    y: to.y + (box.y - from.y) * sy,
    width: box.width * sx,
    height: box.height * sy,
  }
}
