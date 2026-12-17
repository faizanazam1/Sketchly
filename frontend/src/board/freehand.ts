import type { Box, FreehandPoint, FreehandShape, Point } from './types'

/**
 * Freehand strokes: how their points are stored and how they map to Board coordinates.
 *
 * Stored layout: `points` are relative to the Shape's x and y, rounded to 0.01, and the stored
 * points always start at (0, 0), so the Shape's box is exactly the extent of its points. Points
 * are written once at Commit and never edited. Moving a stroke changes x and y only. Resizing
 * changes width and height only, and the points are scaled at render time (and for hit tests)
 * from their own extent to the current box. No new points are ever written for a resize.
 */

/** Stroke diameter per unit of strokeWidth. */
const SIZE_PER_STROKE_WIDTH = 3

/** Diameter, in Board units, of the outline perfect-freehand draws for a stroke width. */
export function strokeSize(strokeWidth: number): number {
  return strokeWidth * SIZE_PER_STROKE_WIDTH
}

/** Whether a stored or input point is a finite `[x, y, pressure]` with pressure in 0..1. */
export function isFreehandPoint(value: unknown): value is FreehandPoint {
  if (!Array.isArray(value) || value.length !== 3) return false
  const [x, y, pressure] = value as unknown[]
  return (
    typeof x === 'number' &&
    Number.isFinite(x) &&
    typeof y === 'number' &&
    Number.isFinite(y) &&
    typeof pressure === 'number' &&
    Number.isFinite(pressure) &&
    pressure >= 0 &&
    pressure <= 1
  )
}

/**
 * Round absolute input points (to 0.01 and pressure to 0.01, clamped to 0..1) and turn them into
 * the stored layout: the box, and points relative to the box's top-left corner. Works in integer
 * hundredths so that the stored values are exact decimals.
 */
export function normalizeFreehand(
  input: readonly (readonly [number, number, number])[],
): { box: Box; points: FreehandPoint[] } | undefined {
  const cents: [number, number, number][] = []
  for (const [x, y, pressure] of input) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(pressure)) continue
    const clamped = Math.min(1, Math.max(0, pressure))
    cents.push([Math.round(x * 100), Math.round(y * 100), Math.round(clamped * 100)])
  }
  if (cents.length === 0) return undefined

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of cents) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const points = cents.map(([x, y, pressure]): FreehandPoint => [(x - minX) / 100, (y - minY) / 100, pressure / 100])
  return {
    box: { x: minX / 100, y: minY / 100, width: (maxX - minX) / 100, height: (maxY - minY) / 100 },
    points,
  }
}

/**
 * The stroke's points in Board coordinates, scaled from the points' own extent to the Shape's
 * current box. Unchanged geometry (no resize) gives the stored points shifted by x and y.
 * An axis with no extent in the points (a straight vertical or horizontal stroke) is not scaled.
 */
export function freehandBoardPoints(shape: FreehandShape): FreehandPoint[] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of shape.points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const scaleX = maxX > minX ? shape.width / (maxX - minX) : 1
  const scaleY = maxY > minY ? shape.height / (maxY - minY) : 1
  return shape.points.map(([x, y, pressure]) => [
    shape.x + (x - minX) * scaleX,
    shape.y + (y - minY) * scaleY,
    pressure,
  ])
}

/** Distance from a point to the polyline through the points (a single point is a dot). */
export function distanceToPolyline(point: Point, points: readonly FreehandPoint[]): number {
  if (points.length === 0) return Infinity
  if (points.length === 1) return Math.hypot(point.x - points[0][0], point.y - points[0][1])
  let best = Infinity
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[i + 1]
    best = Math.min(best, distanceToSegment(point, ax, ay, bx, by))
  }
  return best
}

function distanceToSegment(point: Point, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return Math.hypot(point.x - ax, point.y - ay)
  const t = Math.min(1, Math.max(0, ((point.x - ax) * dx + (point.y - ay) * dy) / lengthSquared))
  return Math.hypot(point.x - (ax + t * dx), point.y - (ay + t * dy))
}
