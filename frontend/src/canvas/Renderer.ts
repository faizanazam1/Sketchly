import { freehandBoardPoints } from '../board/freehand'
import type { Box, FreehandPoint, FreehandShape, Shape, StickyShape, TextShape } from '../board/types'
import type { StrokeDraft } from '../tools/types'
import { HANDLE_SIZE, handlePoints } from './handles'
import { lineHeightOf, TEXT_PADDING, wrapText } from './textLayout'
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
  /** The text or sticky Shape being edited in the HTML text box. Its text is not drawn here. */
  readonly editingId?: string | null
}

const SELECTION_COLOR = '#4a7bd0'
const SELECTION_PADDING = 3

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
        case 'text':
          this.drawText(shape, shape.id === scene.editingId)
          break
        case 'sticky':
          this.drawSticky(shape, shape.id === scene.editingId)
          break
      }
    }
    if (scene.stroke) this.fillStroke(scene.stroke.points, scene.stroke.strokeColor, scene.stroke.strokeWidth, false)
    for (const shape of scene.shapes) {
      if (scene.selectedIds.has(shape.id)) this.drawSelectedOutline(shape)
    }
    if (scene.selectionBounds) this.drawHandles(scene.selectionBounds)
    if (scene.outline) this.drawDashed(scene.outline)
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

  /** Text is drawn in the stroke colour, wrapped to the box width. Nothing is drawn behind it. */
  private drawText(shape: TextShape, hidden: boolean): void {
    if (hidden) return
    this.drawWrappedText(shape)
  }

  /** A sticky note is a coloured square with its text on top. */
  private drawSticky(shape: StickyShape, hidden: boolean): void {
    const ctx = this.context
    ctx.fillStyle = shape.stickyColor
    ctx.fillRect(shape.x, shape.y, shape.width, shape.height)
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)'
    ctx.lineWidth = 1
    ctx.strokeRect(shape.x, shape.y, shape.width, shape.height)
    if (!hidden) this.drawWrappedText(shape)
  }

  private drawWrappedText(shape: TextShape | StickyShape): void {
    const ctx = this.context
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
