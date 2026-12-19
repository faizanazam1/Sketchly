/**
 * Pure arrow geometry: how stored arrow ends turn into drawn points. The Board model reads and
 * writes the stored form; queries call `resolveArrowEnds` against the targets' current geometry.
 *
 * Rules (spec "Board model"):
 * - A bound end's attach point is `target.x + ax * width`, `target.y + ay * height`.
 * - The arrow is drawn from outline to outline: each bound end is clipped against its own target,
 *   along the line between the two attach points (exit point of that line from the target).
 * - A bound end whose target does not exist (deleted, never arrived, or not a Shape that can be
 *   bound) is drawn at its stored last position and reported as unattached.
 */
import { geoExit, isPathGeoKind } from './geoShapes'
import type { ArrowEnd, ArrowStyle, Box, Point, Shape, ShapeCommon } from './types'

/** An arrow end as stored in the Board: one Yjs key holding one of these plain values. */
export type StoredArrowEnd =
  | { readonly type: 'free'; readonly x: number; readonly y: number }
  | {
      readonly type: 'bound'
      readonly shapeId: string
      /** Attach point relative to the target box, each in [0, 1]. */
      readonly ax: number
      readonly ay: number
      /** Last absolute position, as drawn when it was last written or refreshed. */
      readonly x: number
      readonly y: number
    }

/** An arrow as stored: common Shape properties plus the two stored ends. */
export interface StoredArrow extends ShapeCommon, ArrowStyle {
  readonly kind: 'arrow'
  readonly start: StoredArrowEnd
  readonly end: StoredArrowEnd
}

/** Looks up a live, non-arrow Shape by ID. Returns undefined when the target does not exist. */
export type TargetOf = (id: string) => Shape | undefined

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** The point the end is attached at: the target's relative point, or the stored position when unbound or dangling. */
export function attachOf(end: StoredArrowEnd, targetOf: TargetOf): Point {
  if (end.type === 'free') return { x: end.x, y: end.y }
  const target = targetOf(end.shapeId)
  if (!target) return { x: end.x, y: end.y }
  return { x: target.x + end.ax * target.width, y: target.y + end.ay * target.height }
}

/** Whether the end is a binding whose target no longer exists. */
export function isDangling(end: StoredArrowEnd, targetOf: TargetOf): boolean {
  return end.type === 'bound' && targetOf(end.shapeId) === undefined
}

/**
 * Where a segment that starts inside a Shape's outline (at `from`) leaves it on the way to
 * `toward`. If `toward` is inside too, the result is `toward`; if `from` is not inside, it is `from`.
 */
export function exitPoint(shape: Shape, from: Point, toward: Point): Point {
  const t =
    shape.kind === 'ellipse'
      ? ellipseExit(shape, from, toward)
      : isPathGeoKind(shape.kind)
        ? geoExit(shape.kind, shape, from, toward)
        : boxExit(shape, from, toward)
  return { x: from.x + (toward.x - from.x) * t, y: from.y + (toward.y - from.y) * t }
}

/** Parameter in [0, 1] of the exit along the segment, for a rectangle-like box. */
function boxExit(box: Box, from: Point, toward: Point): number {
  let tMin = 0
  let tMax = 1
  const axes: [number, number, number, number][] = [
    [from.x, toward.x - from.x, box.x, box.x + box.width],
    [from.y, toward.y - from.y, box.y, box.y + box.height],
  ]
  for (const [p, d, lo, hi] of axes) {
    if (d === 0) {
      if (p < lo || p > hi) return 0
      continue
    }
    const t1 = (lo - p) / d
    const t2 = (hi - p) / d
    tMin = Math.max(tMin, Math.min(t1, t2))
    tMax = Math.min(tMax, Math.max(t1, t2))
    if (tMin > tMax) return 0
  }
  return tMax
}

/** Parameter in [0, 1] of the exit along the segment, for the ellipse inscribed in the box. */
function ellipseExit(box: Box, from: Point, toward: Point): number {
  const rx = box.width / 2
  const ry = box.height / 2
  if (rx <= 0 || ry <= 0) return boxExit(box, from, toward)
  const ux = (from.x - (box.x + rx)) / rx
  const uy = (from.y - (box.y + ry)) / ry
  const dx = (toward.x - from.x) / rx
  const dy = (toward.y - from.y) / ry
  const a = dx * dx + dy * dy
  if (a === 0) return 0
  const b = ux * dx + uy * dy
  const c = ux * ux + uy * uy - 1
  const disc = b * b - a * c
  if (disc < 0) return 0
  // `from` is inside, so c <= 0 and the larger root is the exit.
  const t = (-b + Math.sqrt(disc)) / a
  return Math.min(1, Math.max(0, t))
}

/** Drawn positions of both ends, and whether each is attached. Pure: depends only on its inputs. */
export function resolveArrowEnds(
  start: StoredArrowEnd,
  end: StoredArrowEnd,
  targetOf: TargetOf,
): { start: ArrowEnd; end: ArrowEnd } {
  const startTarget = start.type === 'bound' ? targetOf(start.shapeId) : undefined
  const endTarget = end.type === 'bound' ? targetOf(end.shapeId) : undefined
  const startAttach = attachOf(start, targetOf)
  const endAttach = attachOf(end, targetOf)
  const startDrawn = startTarget ? exitPoint(startTarget, startAttach, endAttach) : startAttach
  const endDrawn = endTarget ? exitPoint(endTarget, endAttach, startAttach) : endAttach
  return {
    start: resolvedEnd(startDrawn, start, startTarget),
    end: resolvedEnd(endDrawn, end, endTarget),
  }
}

function resolvedEnd(drawn: Point, stored: StoredArrowEnd, target: Shape | undefined): ArrowEnd {
  if (stored.type === 'bound' && target) {
    return { x: drawn.x, y: drawn.y, attached: true, shapeId: stored.shapeId }
  }
  return { x: drawn.x, y: drawn.y, attached: false }
}

/**
 * The stored form of an end being written now. A bound end whose target exists gets its attach
 * point clamped to [0, 1] and its last position recomputed, clipped against the other end's attach
 * point. A bound end whose target does not exist keeps the position it was given (a dangling binding).
 */
export function storeArrowEnd(input: StoredArrowEnd, otherAttach: Point, targetOf: TargetOf): StoredArrowEnd {
  if (input.type === 'free') return { type: 'free', x: input.x, y: input.y }
  const target = targetOf(input.shapeId)
  const ax = clamp01(input.ax)
  const ay = clamp01(input.ay)
  if (!target) return { type: 'bound', shapeId: input.shapeId, ax, ay, x: input.x, y: input.y }
  const attach = { x: target.x + ax * target.width, y: target.y + ay * target.height }
  const drawn = exitPoint(target, attach, otherAttach)
  return { type: 'bound', shapeId: input.shapeId, ax, ay, x: drawn.x, y: drawn.y }
}

/** Maps a point from the frame `from` to the frame `to`, scaling proportionally. */
export function mapPoint(point: Point, from: Box, to: Box): Point {
  const sx = from.width > 0 ? to.width / from.width : 1
  const sy = from.height > 0 ? to.height / from.height : 1
  return { x: to.x + (point.x - from.x) * sx, y: to.y + (point.y - from.y) * sy }
}

/** The smallest box containing the points. */
export function boxOfPoints(points: readonly Point[]): Box {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}
