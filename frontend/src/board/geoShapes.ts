import type { Box, GeoKind, Point } from './types'

/**
 * Outlines of the geometric Shapes other than rectangles and ellipses (which canvas and SVG draw
 * natively). Each figure is defined once, in unit coordinates, and stretched to fill its Shape's
 * box exactly. Painting, SVG export, hit tests and arrow attachment all use these outlines, so what
 * is drawn is what is hit.
 */

/** A figure with a path outline: every geometric kind except the natively drawn two. */
export type PathGeoKind = Exclude<GeoKind, 'rectangle' | 'ellipse'>

export type PathCommand =
  | { readonly op: 'M' | 'L'; readonly x: number; readonly y: number }
  | { readonly op: 'Q'; readonly cx: number; readonly cy: number; readonly x: number; readonly y: number }
  | {
      readonly op: 'C'
      readonly c1x: number
      readonly c1y: number
      readonly c2x: number
      readonly c2y: number
      readonly x: number
      readonly y: number
    }
  | { readonly op: 'Z' }

export function isPathGeoKind(kind: string): kind is PathGeoKind {
  return Object.hasOwn(FIGURES, kind)
}

/** Line segments per curve when an outline is flattened into a polygon for hit tests. */
const CURVE_STEPS = 10

/** Points of a star: outer and inner corners alternate. */
const STAR_POINTS = 5
/** Inner corner radius of the star, as a share of the outer radius. */
const STAR_INNER = 0.42
/** Bumps around the cloud. */
const CLOUD_BUMPS = 8

function polygon(points: readonly (readonly [number, number])[]): PathCommand[] {
  return [
    ...points.map(([x, y], i): PathCommand => ({ op: i === 0 ? 'M' : 'L', x, y })),
    { op: 'Z' },
  ]
}

function star(): PathCommand[] {
  const points: [number, number][] = []
  for (let i = 0; i < STAR_POINTS * 2; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.5 * STAR_INNER
    const angle = -Math.PI / 2 + (i * Math.PI) / STAR_POINTS
    points.push([0.5 + r * Math.cos(angle), 0.5 + r * Math.sin(angle)])
  }
  return polygon(points)
}

/** Bumps bulging out from an ellipse: each runs between two points on it, curving out past it. */
function cloud(): PathCommand[] {
  const base = 0.36
  const reach = 0.62
  const offset = Math.PI / CLOUD_BUMPS
  const at = (angle: number, r: number) => ({ x: 0.5 + r * Math.cos(angle), y: 0.5 + r * Math.sin(angle) })
  const step = (2 * Math.PI) / CLOUD_BUMPS
  const commands: PathCommand[] = [{ op: 'M', ...at(offset, base) }]
  for (let i = 0; i < CLOUD_BUMPS; i++) {
    const control = at(offset + (i + 0.5) * step, reach)
    const to = at(offset + (i + 1) * step, base)
    commands.push({ op: 'Q', cx: control.x, cy: control.y, x: to.x, y: to.y })
  }
  commands.push({ op: 'Z' })
  return commands
}

function heart(): PathCommand[] {
  const c = (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): PathCommand => ({
    op: 'C',
    c1x,
    c1y,
    c2x,
    c2y,
    x,
    y,
  })
  return [
    { op: 'M', x: 0.5, y: 0.28 },
    c(0.5, 0.12, 0.38, 0.02, 0.25, 0.02),
    c(0.08, 0.02, 0, 0.17, 0, 0.32),
    c(0, 0.55, 0.22, 0.72, 0.5, 0.98),
    c(0.78, 0.72, 1, 0.55, 1, 0.32),
    c(1, 0.17, 0.92, 0.02, 0.75, 0.02),
    c(0.62, 0.02, 0.5, 0.12, 0.5, 0.28),
    { op: 'Z' },
  ]
}

const FIGURES: Record<PathGeoKind, () => PathCommand[]> = {
  diamond: () => polygon([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]),
  triangle: () => polygon([[0.5, 0], [1, 1], [0, 1]]),
  hexagon: () => polygon([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]]),
  star,
  cloud,
  heart,
}

/** Applies `f` to every point of a command, control points included. */
function mapCommand(command: PathCommand, f: (x: number, y: number) => [number, number]): PathCommand {
  switch (command.op) {
    case 'M':
    case 'L': {
      const [x, y] = f(command.x, command.y)
      return { op: command.op, x, y }
    }
    case 'Q': {
      const [cx, cy] = f(command.cx, command.cy)
      const [x, y] = f(command.x, command.y)
      return { op: 'Q', cx, cy, x, y }
    }
    case 'C': {
      const [c1x, c1y] = f(command.c1x, command.c1y)
      const [c2x, c2y] = f(command.c2x, command.c2y)
      const [x, y] = f(command.x, command.y)
      return { op: 'C', c1x, c1y, c2x, c2y, x, y }
    }
    case 'Z':
      return command
  }
}

/** The points of an outline with its curves flattened into line segments. */
function flatten(commands: readonly PathCommand[]): Point[] {
  const points: Point[] = []
  let current: Point = { x: 0, y: 0 }
  for (const command of commands) {
    switch (command.op) {
      case 'M':
      case 'L':
        current = { x: command.x, y: command.y }
        points.push(current)
        break
      case 'Q':
        for (let i = 1; i <= CURVE_STEPS; i++) {
          const t = i / CURVE_STEPS
          const u = 1 - t
          points.push({
            x: u * u * current.x + 2 * u * t * command.cx + t * t * command.x,
            y: u * u * current.y + 2 * u * t * command.cy + t * t * command.y,
          })
        }
        current = { x: command.x, y: command.y }
        break
      case 'C':
        for (let i = 1; i <= CURVE_STEPS; i++) {
          const t = i / CURVE_STEPS
          const u = 1 - t
          points.push({
            x: u * u * u * current.x + 3 * u * u * t * command.c1x + 3 * u * t * t * command.c2x + t * t * t * command.x,
            y: u * u * u * current.y + 3 * u * u * t * command.c1y + 3 * u * t * t * command.c2y + t * t * t * command.y,
          })
        }
        current = { x: command.x, y: command.y }
        break
      case 'Z':
        break
    }
  }
  return points
}

interface UnitFigure {
  readonly commands: readonly PathCommand[]
  readonly polygon: readonly Point[]
}

const unitFigures = new Map<PathGeoKind, UnitFigure>()

/**
 * The figure in unit coordinates, stretched so that its flattened outline spans exactly 0..1 on
 * both axes (a star's lower points, a cloud's bumps). Built once per kind.
 */
function unitFigure(kind: PathGeoKind): UnitFigure {
  const cached = unitFigures.get(kind)
  if (cached) return cached
  const raw = FIGURES[kind]()
  const rawPoints = flatten(raw)
  const minX = Math.min(...rawPoints.map((p) => p.x))
  const maxX = Math.max(...rawPoints.map((p) => p.x))
  const minY = Math.min(...rawPoints.map((p) => p.y))
  const maxY = Math.max(...rawPoints.map((p) => p.y))
  const normalize = (x: number, y: number): [number, number] => [(x - minX) / (maxX - minX), (y - minY) / (maxY - minY)]
  const commands = raw.map((command) => mapCommand(command, normalize))
  const figure = { commands, polygon: flatten(commands) }
  unitFigures.set(kind, figure)
  return figure
}

function toBox(box: Box): (x: number, y: number) => [number, number] {
  return (x, y) => [box.x + x * box.width, box.y + y * box.height]
}

/** The outline of a figure fitted to a box, in Board coordinates. */
export function geoPath(kind: PathGeoKind, box: Box): PathCommand[] {
  const f = toBox(box)
  return unitFigure(kind).commands.map((command) => mapCommand(command, f))
}

/** The outline flattened into a polygon, in Board coordinates. */
export function geoPolygon(kind: PathGeoKind, box: Box): Point[] {
  return unitFigure(kind).polygon.map((p) => ({ x: box.x + p.x * box.width, y: box.y + p.y * box.height }))
}

/** Lays the outline on a canvas context as a new path. */
export function traceGeoPath(ctx: CanvasRenderingContext2D, kind: PathGeoKind, box: Box): void {
  ctx.beginPath()
  for (const command of geoPath(kind, box)) {
    switch (command.op) {
      case 'M':
        ctx.moveTo(command.x, command.y)
        break
      case 'L':
        ctx.lineTo(command.x, command.y)
        break
      case 'Q':
        ctx.quadraticCurveTo(command.cx, command.cy, command.x, command.y)
        break
      case 'C':
        ctx.bezierCurveTo(command.c1x, command.c1y, command.c2x, command.c2y, command.x, command.y)
        break
      case 'Z':
        ctx.closePath()
        break
    }
  }
}

/** The outline as SVG path data. Coordinates go through `format` (the export rounds them). */
export function geoPathData(kind: PathGeoKind, box: Box, format: (value: number) => string = String): string {
  return geoPath(kind, box)
    .map((command) => {
      switch (command.op) {
        case 'M':
        case 'L':
          return `${command.op}${format(command.x)} ${format(command.y)}`
        case 'Q':
          return `Q${format(command.cx)} ${format(command.cy)} ${format(command.x)} ${format(command.y)}`
        case 'C':
          return `C${format(command.c1x)} ${format(command.c1y)} ${format(command.c2x)} ${format(command.c2y)} ${format(command.x)} ${format(command.y)}`
        case 'Z':
          return 'Z'
      }
    })
    .join(' ')
}

/** Whether a point is inside a polygon (even-odd rule). */
function insidePolygon(points: readonly Point[], point: Point): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]
    const b = points[j]
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared))
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}

/**
 * Whether a point hits a figure: inside its outline, or within `tolerance` Board units of it.
 * Like rectangles and ellipses, a figure is hit on its whole area, filled or not.
 */
export function geoContainsPoint(kind: PathGeoKind, box: Box, point: Point, tolerance = 0): boolean {
  if (
    point.x < box.x - tolerance ||
    point.x > box.x + box.width + tolerance ||
    point.y < box.y - tolerance ||
    point.y > box.y + box.height + tolerance
  ) {
    return false
  }
  const points = geoPolygon(kind, box)
  if (insidePolygon(points, point)) return true
  if (tolerance <= 0) return false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    if (distanceToSegment(point, points[j], points[i]) <= tolerance) return true
  }
  return false
}

/**
 * Parameter in [0, 1] along the segment from `from` to `toward` where it first leaves the figure's
 * outline. 0 when `from` is outside the figure; 1 when the whole segment is inside.
 */
export function geoExit(kind: PathGeoKind, box: Box, from: Point, toward: Point): number {
  const points = geoPolygon(kind, box)
  if (!insidePolygon(points, from)) return 0
  const dx = toward.x - from.x
  const dy = toward.y - from.y
  let first = 1
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j]
    const b = points[i]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const denominator = dx * ey - dy * ex
    if (denominator === 0) continue
    const t = ((a.x - from.x) * ey - (a.y - from.y) * ex) / denominator
    const s = ((a.x - from.x) * dy - (a.y - from.y) * dx) / denominator
    if (t > 0 && t < first && s >= 0 && s <= 1) first = t
  }
  return first
}
