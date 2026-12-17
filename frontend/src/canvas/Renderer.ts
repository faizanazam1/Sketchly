import { DEFAULT_STYLE } from '../board/BoardModel'
import { freehandBoardPoints } from '../board/freehand'
import type { ArrowShape, Box, FreehandPoint, FreehandShape, Point, Shape } from '../board/types'
import type { StrokeDraft } from '../tools/types'
import { HANDLE_SIZE, handlePoints } from './handles'
import { strokePath } from './strokes'

/** Everything the renderer draws for one frame. The renderer holds no state of its own. */
export interface Scene {
  readonly shapes: readonly Shape[]
  readonly selectedIds: ReadonlySet<string>
  /** Bounding box of the selection, drawn with resize handles. Null when no selection is shown. */
  readonly selectionBounds: Box | null
  /** A dashed outline: a rectangle Preview or a selection box. */
  readonly outline: Box | null
  /** A freehand stroke still being drawn. */
  readonly stroke?: StrokeDraft | null
  /** The Shape an arrow end would attach to, drawn with a highlight. */
  readonly highlightId?: string | null
  /** An arrow being drawn, not yet a Shape. */
  readonly arrowDraft?: { readonly start: Point; readonly end: Point } | null
}

const SELECTION_COLOR = '#4a7bd0'
const SELECTION_PADDING = 3
const HIGHLIGHT_PADDING = 6

/** Draws Shapes, the selection and an optional dashed outline on a Canvas 2D context. */
export class Renderer {
  private readonly context: CanvasRenderingContext2D

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D is not available')
    this.context = context
  }

  /** Size the backing store to the element's CSS size, scaled for the device pixel ratio. */
  resize(): void {
    const ratio = window.devicePixelRatio || 1
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight
    this.canvas.width = Math.round(width * ratio)
    this.canvas.height = Math.round(height * ratio)
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  draw(scene: Scene): void {
    const ctx = this.context
    ctx.clearRect(0, 0, this.canvas.clientWidth, this.canvas.clientHeight)
    for (const shape of scene.shapes) {
      switch (shape.kind) {
        case 'rectangle':
          this.drawRectangle(shape)
          break
        case 'ellipse':
          this.drawEllipse(shape)
          break
        case 'freehand':
          this.drawFreehand(shape)
          break
        case 'arrow':
          this.drawArrow(shape.start, shape.end, shape.strokeColor, shape.strokeWidth)
          break
      }
    }
    if (scene.stroke) this.fillStroke(scene.stroke.points, scene.stroke.strokeColor, scene.stroke.strokeWidth, false)
    for (const shape of scene.shapes) {
      if (scene.selectedIds.has(shape.id)) this.drawSelectedOutline(shape)
      if (shape.kind === 'arrow' && scene.selectedIds.has(shape.id)) this.drawArrowEndHandles(shape)
    }
    if (scene.selectionBounds) this.drawHandles(scene.selectionBounds)
    if (scene.highlightId) {
      const target = scene.shapes.find((shape) => shape.id === scene.highlightId)
      if (target) this.drawHighlight(target)
    }
    if (scene.arrowDraft) {
      this.drawArrow(scene.arrowDraft.start, scene.arrowDraft.end, DEFAULT_STYLE.strokeColor, DEFAULT_STYLE.strokeWidth)
    }
    if (scene.outline) this.drawDashed(scene.outline)
  }

  /** A straight line from start to end with an arrowhead at end. Its ends are the drawn points. */
  private drawArrow(start: Point, end: Point, color: string, strokeWidth: number): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = strokeWidth
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(end.x, end.y)
    ctx.stroke()
    const angle = Math.atan2(end.y - start.y, end.x - start.x)
    const size = 8 + strokeWidth * 2
    const spread = Math.PI / 6
    ctx.beginPath()
    ctx.moveTo(end.x, end.y)
    ctx.lineTo(end.x - size * Math.cos(angle - spread), end.y - size * Math.sin(angle - spread))
    ctx.lineTo(end.x - size * Math.cos(angle + spread), end.y - size * Math.sin(angle + spread))
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  /** Round handles at both ends of a selected arrow. */
  private drawArrowEndHandles(shape: ArrowShape): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.fillStyle = '#ffffff'
    ctx.lineWidth = 1
    for (const end of [shape.start, shape.end]) {
      ctx.beginPath()
      ctx.arc(end.x, end.y, HANDLE_SIZE / 2, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }

  /** A highlight around a Shape that an arrow end would attach to. */
  private drawHighlight(shape: Shape): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = 2
    ctx.strokeRect(
      shape.x - HIGHLIGHT_PADDING,
      shape.y - HIGHLIGHT_PADDING,
      shape.width + HIGHLIGHT_PADDING * 2,
      shape.height + HIGHLIGHT_PADDING * 2,
    )
    ctx.restore()
  }

  /** A stroke is filled with its stroke colour; it has no fill of its own. */
  private drawFreehand(shape: FreehandShape): void {
    this.fillStroke(freehandBoardPoints(shape), shape.strokeColor, shape.strokeWidth, true)
  }

  private fillStroke(points: readonly FreehandPoint[], color: string, strokeWidth: number, complete: boolean): void {
    const ctx = this.context
    ctx.save()
    ctx.fillStyle = color
    ctx.fill(strokePath(points, strokeWidth, complete))
    ctx.restore()
  }

  private drawRectangle(shape: Shape): void {
    const ctx = this.context
    if (shape.fillColor !== 'transparent') {
      ctx.fillStyle = shape.fillColor
      ctx.fillRect(shape.x, shape.y, shape.width, shape.height)
    }
    ctx.strokeStyle = shape.strokeColor
    ctx.lineWidth = shape.strokeWidth
    ctx.strokeRect(shape.x, shape.y, shape.width, shape.height)
  }

  private drawEllipse(shape: Shape): void {
    const ctx = this.context
    ctx.beginPath()
    ctx.ellipse(
      shape.x + shape.width / 2,
      shape.y + shape.height / 2,
      shape.width / 2,
      shape.height / 2,
      0,
      0,
      Math.PI * 2,
    )
    if (shape.fillColor !== 'transparent') {
      ctx.fillStyle = shape.fillColor
      ctx.fill()
    }
    ctx.strokeStyle = shape.strokeColor
    ctx.lineWidth = shape.strokeWidth
    ctx.stroke()
  }

  private drawSelectedOutline(shape: Shape): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = 1
    ctx.strokeRect(
      shape.x - SELECTION_PADDING,
      shape.y - SELECTION_PADDING,
      shape.width + SELECTION_PADDING * 2,
      shape.height + SELECTION_PADDING * 2,
    )
    ctx.restore()
  }

  private drawHandles(bounds: Box): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = 1
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height)
    ctx.fillStyle = '#ffffff'
    const half = HANDLE_SIZE / 2
    for (const point of Object.values(handlePoints(bounds))) {
      ctx.fillRect(point.x - half, point.y - half, HANDLE_SIZE, HANDLE_SIZE)
      ctx.strokeRect(point.x - half, point.y - half, HANDLE_SIZE, HANDLE_SIZE)
    }
    ctx.restore()
  }

  private drawDashed(box: Box): void {
    const ctx = this.context
    ctx.save()
    ctx.setLineDash([6, 4])
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = 1
    ctx.strokeRect(box.x, box.y, box.width, box.height)
    ctx.restore()
  }
}
