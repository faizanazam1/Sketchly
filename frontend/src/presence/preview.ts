import { mapPoint, boxOfPoints } from '../board/arrows'
import { isFreehandPoint } from '../board/freehand'
import type { ArrowShape, Box, FreehandPoint, Point, Shape } from '../board/types'
import type { Overlay } from '../tools/types'

/**
 * Previews: what a Participant is doing in a gesture that has not been committed yet. They travel
 * through Presence (awareness), never through the Board. The sender publishes a body; Presence adds
 * a `seq` that changes on every publish, so receivers can tell a fresh Preview from a stale one.
 */

/** Only the last this many points of a stroke are sent, to bound the message size. */
export const PREVIEW_POINT_LIMIT = 500
/** At most this many Shapes of a move or resize are sent, and accepted, in one Preview. */
export const PREVIEW_SHAPE_LIMIT = 500
/** A remote Preview not refreshed for this long is hidden. */
export const PREVIEW_TTL_MS = 5000
/** While a gesture is active, its Preview is published at least this often even if the pointer is still. */
export const PREVIEW_HEARTBEAT_MS = 1000

/** Longest Shape ID accepted in a Preview. Shape IDs are UUIDs; this is a sanity cap. */
const ID_LIMIT = 100
/** Stroke widths above this are rejected as malformed. */
const STROKE_WIDTH_LIMIT = 100
/** Rounding for coordinates sent in a Preview: hundredths, like stored freehand points. */
const COORDINATE_SCALE = 100

/** The kinds of box Shape a draft can preview. */
export type DraftKind = 'rectangle' | 'ellipse'

/** One Shape's geometry during a move or resize. */
export interface ShapeGeometry extends Box {
  readonly id: string
}

/** The content of a Preview, without the sequence number Presence adds. */
export type PreviewBody =
  /** An in-progress freehand stroke: its last points, and its width. */
  | { readonly kind: 'stroke'; readonly strokeWidth: number; readonly points: readonly FreehandPoint[] }
  /** Shapes being moved or resized: their geometry during the gesture. */
  | { readonly kind: 'shapes'; readonly shapes: readonly ShapeGeometry[] }
  /** A rectangle or ellipse being drawn. */
  | { readonly kind: 'outline'; readonly shape: DraftKind; readonly box: Box }
  /** An arrow being drawn (`id` null) or one end of an existing arrow being dragged (`id` set). */
  | { readonly kind: 'arrow'; readonly id: string | null; readonly start: Point; readonly end: Point }

/** A Preview as it travels: the body plus a sequence number that changes on every publish. */
export type Preview = PreviewBody & { readonly seq: number }

/** What a receiver draws for one remote Preview, in Board coordinates, in the sender's colour. */
export type ResolvedPreview =
  | { readonly kind: 'stroke'; readonly colour: string; readonly strokeWidth: number; readonly points: readonly FreehandPoint[] }
  /** Copies of Shapes at their previewed geometry, drawn semi-transparent over the committed Board. */
  | { readonly kind: 'ghosts'; readonly colour: string; readonly shapes: readonly Shape[] }
  | { readonly kind: 'outline'; readonly colour: string; readonly shape: DraftKind; readonly box: Box }
  | { readonly kind: 'arrow'; readonly colour: string; readonly start: Point; readonly end: Point }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isBox(value: unknown): value is Box {
  return isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y) && isFiniteNumber(value.width) && isFiniteNumber(value.height) && value.width >= 0 && value.height >= 0
}

function isPoint(value: unknown): value is Point {
  return isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y)
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= ID_LIMIT
}

/** A Preview from the wire, or null when it is malformed or over its size caps. */
export function parsePreview(value: unknown): Preview | null {
  if (!isRecord(value)) return null
  const { kind, seq } = value
  if (!Number.isInteger(seq) || (seq as number) < 0) return null
  switch (kind) {
    case 'stroke': {
      const { strokeWidth, points } = value
      if (!isFiniteNumber(strokeWidth) || strokeWidth <= 0 || strokeWidth > STROKE_WIDTH_LIMIT) return null
      if (!Array.isArray(points) || points.length === 0 || points.length > PREVIEW_POINT_LIMIT) return null
      if (!points.every(isFreehandPoint)) return null
      return { kind, seq: seq as number, strokeWidth, points: points.map(([x, y, p]) => [x, y, p] as const) }
    }
    case 'shapes': {
      const { shapes } = value
      if (!Array.isArray(shapes) || shapes.length === 0 || shapes.length > PREVIEW_SHAPE_LIMIT) return null
      const parsed: ShapeGeometry[] = []
      for (const entry of shapes) {
        if (!isRecord(entry) || !isId(entry.id) || !isBox(entry)) return null
        parsed.push({ id: entry.id, x: entry.x as number, y: entry.y as number, width: entry.width as number, height: entry.height as number })
      }
      return { kind, seq: seq as number, shapes: parsed }
    }
    case 'outline': {
      const { shape, box } = value
      if (shape !== 'rectangle' && shape !== 'ellipse') return null
      if (!isBox(box)) return null
      return { kind, seq: seq as number, shape, box: { x: box.x, y: box.y, width: box.width, height: box.height } }
    }
    case 'arrow': {
      const { id, start, end } = value
      if (id !== null && !isId(id)) return null
      if (!isPoint(start) || !isPoint(end)) return null
      return { kind, seq: seq as number, id, start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } }
    }
    default:
      return null
  }
}

function round(value: number): number {
  return Math.round(value * COORDINATE_SCALE) / COORDINATE_SCALE
}

function roundBox(box: Box): Box {
  return { x: round(box.x), y: round(box.y), width: round(box.width), height: round(box.height) }
}

function roundPoint(point: Point): Point {
  return { x: round(point.x), y: round(point.y) }
}

/**
 * The Preview body for what a gesture is showing right now, or null when it shows nothing to
 * others (a marquee, a press without a draft). `draftKind` is the tool that is drawing a box.
 */
export function bodyOfGesture(overlay: Overlay, draftKind: DraftKind | null): PreviewBody | null {
  if (overlay.stroke) {
    const points = overlay.stroke.points.slice(-PREVIEW_POINT_LIMIT).map(([x, y, p]) => [round(x), round(y), round(p)] as const)
    return { kind: 'stroke', strokeWidth: overlay.stroke.strokeWidth, points }
  }
  if (overlay.arrowPreview) {
    const { id, start, end } = overlay.arrowPreview
    return { kind: 'arrow', id, start: roundPoint(start), end: roundPoint(end) }
  }
  if (overlay.geometry.size > 0) {
    const shapes: ShapeGeometry[] = []
    for (const [id, box] of overlay.geometry) {
      if (shapes.length === PREVIEW_SHAPE_LIMIT) break
      shapes.push({ id, ...roundBox(box) })
    }
    return { kind: 'shapes', shapes }
  }
  if (overlay.outline && draftKind) return { kind: 'outline', shape: draftKind, box: roundBox(overlay.outline) }
  return null
}

/** Whether a remote Preview received at `receivedAt` (local clock) is still shown at `now`. */
export function isPreviewFresh(receivedAt: number, now: number, ttlMs: number = PREVIEW_TTL_MS): boolean {
  return now - receivedAt < ttlMs
}

/**
 * Milliseconds from `now` until the first of the given Previews expires, or null when none is
 * fresh. Receive times are local clock readings, never the sender's.
 */
export function nextPreviewExpiry(receivedAts: readonly number[], now: number, ttlMs: number = PREVIEW_TTL_MS): number | null {
  let next: number | null = null
  for (const receivedAt of receivedAts) {
    if (!isPreviewFresh(receivedAt, now, ttlMs)) continue
    const wait = receivedAt + ttlMs - now
    if (next === null || wait < next) next = wait
  }
  return next
}

/** A copy of an arrow with its ends at the given points, drawn unattached. */
export function arrowWithEnds(shape: ArrowShape, start: Point, end: Point): ArrowShape {
  return {
    ...shape,
    ...boxOfPoints([start, end]),
    start: { x: start.x, y: start.y, attached: false },
    end: { x: end.x, y: end.y, attached: false },
  }
}

/** A copy of a Shape at the geometry a move or resize would give it. Arrow ends follow their box. */
function movedShape(shape: Shape, box: Box): Shape {
  if (shape.kind === 'arrow') {
    return arrowWithEnds(shape, mapPoint(shape.start, shape, box), mapPoint(shape.end, shape, box))
  }
  return { ...shape, x: box.x, y: box.y, width: box.width, height: box.height }
}

/**
 * Turn a remote Preview into what to draw. `committed` reads the Board's current Shapes, which are
 * unchanged until the sender commits. Null when the Preview refers to nothing the receiver has.
 */
export function resolvePreview(
  preview: Preview,
  colour: string,
  committed: (id: string) => Shape | undefined,
): ResolvedPreview | null {
  switch (preview.kind) {
    case 'stroke':
      return { kind: 'stroke', colour, strokeWidth: preview.strokeWidth, points: preview.points }
    case 'outline':
      return { kind: 'outline', colour, shape: preview.shape, box: preview.box }
    case 'arrow': {
      const start = { x: preview.start.x, y: preview.start.y }
      const end = { x: preview.end.x, y: preview.end.y }
      if (preview.id === null) return { kind: 'arrow', colour, start, end }
      const target = committed(preview.id)
      if (!target || target.kind !== 'arrow') return null
      return { kind: 'ghosts', colour, shapes: [arrowWithEnds(target, start, end)] }
    }
    case 'shapes': {
      const shapes: Shape[] = []
      for (const geometry of preview.shapes) {
        const target = committed(geometry.id)
        if (target) shapes.push(movedShape(target, geometry))
      }
      return shapes.length > 0 ? { kind: 'ghosts', colour, shapes } : null
    }
  }
}

/** Resolve every remote Preview. `remotes` are Participants that have one or none. */
export function resolveRemotePreviews(
  remotes: Iterable<{ readonly colour: string; readonly preview?: Preview }>,
  committed: (id: string) => Shape | undefined,
): ResolvedPreview[] {
  const resolved: ResolvedPreview[] = []
  for (const remote of remotes) {
    if (!remote.preview) continue
    const next = resolvePreview(remote.preview, remote.colour, committed)
    if (next) resolved.push(next)
  }
  return resolved
}
