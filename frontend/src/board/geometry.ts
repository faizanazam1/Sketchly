import { geoContainsPoint } from './geoShapes'
import type { Box, Point, Shape } from './types'

/** Whether a point lies inside a box, allowing `tolerance` Board units outside its edges. */
export function boxContainsPoint(box: Box, point: Point, tolerance = 0): boolean {
  return (
    point.x >= box.x - tolerance &&
    point.x <= box.x + box.width + tolerance &&
    point.y >= box.y - tolerance &&
    point.y <= box.y + box.height + tolerance
  )
}

/**
 * Whether a point lies inside the ellipse inscribed in a box, allowing `tolerance` Board units
 * beyond its outline.
 */
export function ellipseContainsPoint(box: Box, point: Point, tolerance = 0): boolean {
  const rx = box.width / 2 + tolerance
  const ry = box.height / 2 + tolerance
  if (rx <= 0 || ry <= 0) return false
  const dx = (point.x - (box.x + box.width / 2)) / rx
  const dy = (point.y - (box.y + box.height / 2)) / ry
  return dx * dx + dy * dy <= 1
}

/**
 * Whether a point hits a Shape: its box for rectangles, the area inside the outline for ellipses
 * and the other geometric figures.
 */
export function shapeContainsPoint(shape: Shape, point: Point, tolerance = 0): boolean {
  switch (shape.kind) {
    case 'rectangle':
      return boxContainsPoint(shape, point, tolerance)
    case 'ellipse':
      return ellipseContainsPoint(shape, point, tolerance)
    case 'diamond':
    case 'triangle':
    case 'hexagon':
    case 'star':
    case 'cloud':
    case 'heart':
      return geoContainsPoint(shape.kind, shape, point, tolerance)
    case 'freehand':
      // Coarse: the stroke's box. The Board model hit-tests strokes against their line.
      return boxContainsPoint(shape, point, tolerance)
    case 'arrow':
      // Arrows are hit only along their line; the Board model handles that (see `distanceToSegment`).
      return false
    case 'text':
    case 'sticky':
      return boxContainsPoint(shape, point, tolerance)
  }
}

/** Whether two boxes overlap with a non-empty area. Boxes that only touch do not overlap. */
export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

/** The box grown by `pad` on every side. */
export function inflate(box: Box, pad: number): Box {
  return { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 }
}

/** The smallest box containing every box given. The list must not be empty. */
export function unionBoxes(boxes: readonly Box[]): Box {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const box of boxes) {
    minX = Math.min(minX, box.x)
    minY = Math.min(minY, box.y)
    maxX = Math.max(maxX, box.x + box.width)
    maxY = Math.max(maxY, box.y + box.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** The box spanned by two corner points, with non-negative width and height. */
export function boxBetween(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
}

/** Distance from a point to the segment between two points. */
export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared))
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}
