import { freehandBoardPoints } from '../board/freehand'
import { type PathGeoKind, traceGeoPath } from '../board/geoShapes'
import type { Arrowheads, FreehandPoint, FreehandShape, Point, Shape, StickyShape, TextShape } from '../board/types'
import { strokePath } from './strokes'
import { TEXT_PADDING, boardFont, lineHeightOf, wrapText } from './textLayout'

/**
 * Per-kind drawing of Shapes on a Canvas 2D context, in Board coordinates. The on-screen Renderer
 * and the PNG export both paint through these functions, so an export looks like the Board.
 * The caller sets up the transform (and clip) before calling.
 */

/** Length of an arrowhead along the line, in Board units. The head scales with the arrow's stroke width. */
export function arrowHeadSize(strokeWidth: number): number {
  return 8 + strokeWidth * 2
}

/** Half the angle at an arrowhead's tip. A little narrower than 30 degrees reads as lighter. */
const ARROW_SPREAD = Math.PI / 7

/** The three corners of an arrowhead: the tip (the end point), then its two back corners. */
export function arrowHeadPoints(start: Point, end: Point, strokeWidth: number): [Point, Point, Point] {
  const angle = Math.atan2(end.y - start.y, end.x - start.x)
  const size = arrowHeadSize(strokeWidth)
  const spread = ARROW_SPREAD
  return [
    { x: end.x, y: end.y },
    { x: end.x - size * Math.cos(angle - spread), y: end.y - size * Math.sin(angle - spread) },
    { x: end.x - size * Math.cos(angle + spread), y: end.y - size * Math.sin(angle + spread) },
  ]
}

/**
 * Where an arrow's shaft stops: just inside the head's base, so the shaft's end never pokes out past
 * the softened tip. An arrow shorter than its head keeps its full shaft.
 */
export function arrowShaftEnd(start: Point, end: Point, strokeWidth: number): Point {
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const back = arrowHeadSize(strokeWidth) * Math.cos(ARROW_SPREAD) * 0.6
  if (length <= back) return end
  const t = (length - back) / length
  return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }
}

/** Corner radius of a rectangle: soft, and never more than a quarter of its shorter side. */
export function rectangleRadius(width: number, height: number): number {
  return Math.max(0, Math.min(8, Math.abs(width) / 4, Math.abs(height) / 4))
}

/** Corner radius of a sticky note. */
export const STICKY_RADIUS = 6

/**
 * Lays a rounded rectangle path on the context (begins a new path). `roundRect` is used where the
 * browser has it: the browser then knows the path is a rounded rectangle and draws its edges the
 * same way whether or not a repaint clip cuts through it, which keeps partial repaints identical to
 * full ones. Elsewhere the corners are drawn with arcs.
 */
export function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.max(0, Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2))
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r)
    return
  }
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

/**
 * Paint one Shape. `editingId` is the text or sticky Shape being edited in the HTML text box: its
 * text is left out, because the box shows it.
 */
export function paintShape(ctx: CanvasRenderingContext2D, shape: Shape, editingId: string | null = null): void {
  switch (shape.kind) {
    case 'rectangle':
      paintRectangle(ctx, shape)
      break
    case 'ellipse':
      paintEllipse(ctx, shape)
      break
    case 'diamond':
    case 'triangle':
    case 'hexagon':
    case 'star':
    case 'cloud':
    case 'heart':
      paintFigure(ctx, shape, shape.kind)
      break
    case 'freehand':
      paintFreehand(ctx, shape)
      break
    case 'arrow':
      paintArrow(ctx, shape.start, shape.end, shape.strokeColor, shape.strokeWidth, shape.arrowheads)
      break
    case 'text':
      if (shape.id !== editingId) paintWrappedText(ctx, shape)
      break
    case 'sticky':
      paintSticky(ctx, shape, shape.id === editingId)
      break
  }
}

/**
 * A straight line from start to end, with a head at the end, at both ends or at neither (a line).
 * Its ends are the drawn points.
 */
export function paintArrow(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: string,
  strokeWidth: number,
  arrowheads: Arrowheads = 'end',
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = strokeWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const shaftEnd = arrowheads === 'none' ? end : arrowShaftEnd(start, end, strokeWidth)
  const shaftStart = arrowheads === 'both' ? arrowShaftEnd(end, start, strokeWidth) : start
  ctx.beginPath()
  ctx.moveTo(shaftStart.x, shaftStart.y)
  ctx.lineTo(shaftEnd.x, shaftEnd.y)
  ctx.stroke()
  if (arrowheads !== 'none') paintArrowHead(ctx, start, end, strokeWidth)
  if (arrowheads === 'both') paintArrowHead(ctx, end, start, strokeWidth)
  ctx.restore()
}

/** A head at `end`, pointing away from `start`: filled, then outlined thinly with round joins to soften its corners. */
function paintArrowHead(ctx: CanvasRenderingContext2D, start: Point, end: Point, strokeWidth: number): void {
  const [tip, left, right] = arrowHeadPoints(start, end, strokeWidth)
  ctx.lineWidth = Math.max(1, strokeWidth / 2)
  ctx.beginPath()
  ctx.moveTo(tip.x, tip.y)
  ctx.lineTo(left.x, left.y)
  ctx.lineTo(right.x, right.y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
}

/** A stroke is a filled outline. A stroke still being drawn is painted the same way as a committed one. */
export function paintStroke(
  ctx: CanvasRenderingContext2D,
  points: readonly FreehandPoint[],
  color: string,
  strokeWidth: number,
): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.fill(strokePath(points, strokeWidth))
  ctx.restore()
}

function paintFreehand(ctx: CanvasRenderingContext2D, shape: FreehandShape): void {
  paintStroke(ctx, freehandBoardPoints(shape), shape.strokeColor, shape.strokeWidth)
}

/** The soft shadow under a sticky note: offset layers, in Board units, so it scales with the zoom. */
export const STICKY_SHADOW = [
  { dy: 1, grow: 0, color: 'rgba(27, 26, 24, 0.06)' },
  { dy: 3, grow: 1, color: 'rgba(27, 26, 24, 0.05)' },
] as const

/** How far, in Board units, a sticky note's shadow reaches past its box (the lowest layer's offset and growth). */
export const STICKY_SHADOW_REACH = Math.max(...STICKY_SHADOW.map((layer) => layer.dy + layer.grow))

/** A sticky note is a coloured card with softly rounded corners, a faint shadow and its text on top. */
function paintSticky(ctx: CanvasRenderingContext2D, shape: StickyShape, hidden: boolean): void {
  ctx.save()
  for (const layer of STICKY_SHADOW) {
    ctx.fillStyle = layer.color
    roundedRectPath(
      ctx,
      shape.x - layer.grow,
      shape.y + layer.dy,
      shape.width + 2 * layer.grow,
      shape.height,
      STICKY_RADIUS + layer.grow,
    )
    ctx.fill()
  }
  ctx.fillStyle = shape.stickyColor
  roundedRectPath(ctx, shape.x, shape.y, shape.width, shape.height, STICKY_RADIUS)
  ctx.fill()
  ctx.restore()
  if (!hidden) paintWrappedText(ctx, shape)
}

/** Text in the stroke colour, wrapped to the box width. */
function paintWrappedText(ctx: CanvasRenderingContext2D, shape: TextShape | StickyShape): void {
  ctx.save()
  ctx.font = boardFont(shape.fontSize)
  ctx.fillStyle = shape.strokeColor
  ctx.textBaseline = 'top'
  const lineHeight = lineHeightOf(shape.fontSize)
  const lines = wrapText(shape.text, Math.max(0, shape.width - 2 * TEXT_PADDING), (line) => ctx.measureText(line).width)
  lines.forEach((line, i) => {
    ctx.fillText(line, shape.x + TEXT_PADDING, shape.y + TEXT_PADDING + i * lineHeight)
  })
  ctx.restore()
}

function paintRectangle(ctx: CanvasRenderingContext2D, shape: Shape): void {
  ctx.save()
  roundedRectPath(ctx, shape.x, shape.y, shape.width, shape.height, rectangleRadius(shape.width, shape.height))
  if (shape.fillColor !== 'transparent') {
    ctx.fillStyle = shape.fillColor
    ctx.fill()
  }
  ctx.strokeStyle = shape.strokeColor
  ctx.lineWidth = shape.strokeWidth
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.restore()
}

/** A figure from `board/geoShapes.ts`, fitted to the Shape's box, with round joins at its corners. */
function paintFigure(ctx: CanvasRenderingContext2D, shape: Shape, kind: PathGeoKind): void {
  ctx.save()
  traceGeoPath(ctx, kind, shape)
  if (shape.fillColor !== 'transparent') {
    ctx.fillStyle = shape.fillColor
    ctx.fill()
  }
  ctx.strokeStyle = shape.strokeColor
  ctx.lineWidth = shape.strokeWidth
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.restore()
}

function paintEllipse(ctx: CanvasRenderingContext2D, shape: Shape): void {
  ctx.beginPath()
  ctx.ellipse(shape.x + shape.width / 2, shape.y + shape.height / 2, shape.width / 2, shape.height / 2, 0, 0, Math.PI * 2)
  if (shape.fillColor !== 'transparent') {
    ctx.fillStyle = shape.fillColor
    ctx.fill()
  }
  ctx.strokeStyle = shape.strokeColor
  ctx.lineWidth = shape.strokeWidth
  ctx.stroke()
}
