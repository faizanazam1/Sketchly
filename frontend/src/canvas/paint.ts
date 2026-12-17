import { freehandBoardPoints } from '../board/freehand'
import type { FreehandPoint, FreehandShape, Point, Shape, StickyShape, TextShape } from '../board/types'
import { strokePath } from './strokes'
import { TEXT_PADDING, lineHeightOf, wrapText } from './textLayout'

/**
 * Per-kind drawing of Shapes on a Canvas 2D context, in Board coordinates. The on-screen Renderer
 * and the PNG export both paint through these functions, so an export looks like the Board.
 * The caller sets up the transform (and clip) before calling.
 */

/** Length of an arrowhead along the line, in Board units. The head scales with the arrow's stroke width. */
export function arrowHeadSize(strokeWidth: number): number {
  return 8 + strokeWidth * 2
}

/** The three corners of an arrowhead: the tip (the end point), then its two back corners. */
export function arrowHeadPoints(start: Point, end: Point, strokeWidth: number): [Point, Point, Point] {
  const angle = Math.atan2(end.y - start.y, end.x - start.x)
  const size = arrowHeadSize(strokeWidth)
  const spread = Math.PI / 6
  return [
    { x: end.x, y: end.y },
    { x: end.x - size * Math.cos(angle - spread), y: end.y - size * Math.sin(angle - spread) },
    { x: end.x - size * Math.cos(angle + spread), y: end.y - size * Math.sin(angle + spread) },
  ]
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
    case 'freehand':
      paintFreehand(ctx, shape)
      break
    case 'arrow':
      paintArrow(ctx, shape.start, shape.end, shape.strokeColor, shape.strokeWidth)
      break
    case 'text':
      if (shape.id !== editingId) paintWrappedText(ctx, shape)
      break
    case 'sticky':
      paintSticky(ctx, shape, shape.id === editingId)
      break
  }
}

/** A straight line from start to end with an arrowhead at end. Its ends are the drawn points. */
export function paintArrow(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: string,
  strokeWidth: number,
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = strokeWidth
  ctx.beginPath()
  ctx.moveTo(start.x, start.y)
  ctx.lineTo(end.x, end.y)
  ctx.stroke()
  const [tip, left, right] = arrowHeadPoints(start, end, strokeWidth)
  ctx.beginPath()
  ctx.moveTo(tip.x, tip.y)
  ctx.lineTo(left.x, left.y)
  ctx.lineTo(right.x, right.y)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** A stroke is a filled outline. `complete` is false while the stroke is still being drawn. */
export function paintStroke(
  ctx: CanvasRenderingContext2D,
  points: readonly FreehandPoint[],
  color: string,
  strokeWidth: number,
  complete: boolean,
): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.fill(strokePath(points, strokeWidth, complete))
  ctx.restore()
}

function paintFreehand(ctx: CanvasRenderingContext2D, shape: FreehandShape): void {
  paintStroke(ctx, freehandBoardPoints(shape), shape.strokeColor, shape.strokeWidth, true)
}

/** A sticky note is a coloured square with its text on top. */
function paintSticky(ctx: CanvasRenderingContext2D, shape: StickyShape, hidden: boolean): void {
  ctx.fillStyle = shape.stickyColor
  ctx.fillRect(shape.x, shape.y, shape.width, shape.height)
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)'
  ctx.lineWidth = 1
  ctx.strokeRect(shape.x, shape.y, shape.width, shape.height)
  if (!hidden) paintWrappedText(ctx, shape)
}

/** Text in the stroke colour, wrapped to the box width. */
function paintWrappedText(ctx: CanvasRenderingContext2D, shape: TextShape | StickyShape): void {
  ctx.save()
  ctx.font = `${shape.fontSize}px sans-serif`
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
  if (shape.fillColor !== 'transparent') {
    ctx.fillStyle = shape.fillColor
    ctx.fillRect(shape.x, shape.y, shape.width, shape.height)
  }
  ctx.strokeStyle = shape.strokeColor
  ctx.lineWidth = shape.strokeWidth
  ctx.strokeRect(shape.x, shape.y, shape.width, shape.height)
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
