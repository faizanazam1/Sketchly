import { freehandBoardPoints } from '../board/freehand'
import type { Box, FreehandPoint, FreehandShape, Shape } from '../board/types'
import type { StrokeDraft } from '../tools/types'
import { HANDLE_SIZE, handlePoints } from './handles'
import { strokePath } from './strokes'

/** One other Participant as the renderer draws them. Coordinates are in Board space. */
export interface RemoteView {
  readonly name: string
  readonly colour: string
  readonly cursor: { readonly x: number; readonly y: number } | null
  readonly selection: readonly string[]
}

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
  /** Other Participants: their cursors and selections. */
  readonly remotes?: readonly RemoteView[]
}

const SELECTION_COLOR = '#4a7bd0'
const SELECTION_PADDING = 3
/** Pointer arrow, in Board units, tip at the origin. */
const CURSOR_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0, 16],
  [4, 12.5],
  [7, 19],
  [9, 18],
  [6, 11.5],
  [11, 11.5],
]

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
      }
    }
    if (scene.stroke) this.fillStroke(scene.stroke.points, scene.stroke.strokeColor, scene.stroke.strokeWidth, false)
    for (const shape of scene.shapes) {
      if (scene.selectedIds.has(shape.id)) this.drawSelectedOutline(shape)
    }
    if (scene.selectionBounds) this.drawHandles(scene.selectionBounds)
    if (scene.outline) this.drawDashed(scene.outline)
    // Remote presence is drawn last so it sits above the local editing overlays.
    const remotes = scene.remotes ?? []
    for (const remote of remotes) this.drawRemoteSelection(remote, scene.shapes)
    for (const remote of remotes) this.drawRemoteCursor(remote)
  }

  /** Other Participants' selections: dashed outlines in their colour. */
  private drawRemoteSelection(remote: RemoteView, shapes: readonly Shape[]): void {
    const ctx = this.context
    const selected = new Set(remote.selection)
    ctx.save()
    ctx.setLineDash([4, 3])
    ctx.strokeStyle = remote.colour
    ctx.lineWidth = 1.5
    for (const shape of shapes) {
      if (!selected.has(shape.id)) continue
      ctx.strokeRect(
        shape.x - SELECTION_PADDING - 2,
        shape.y - SELECTION_PADDING - 2,
        shape.width + (SELECTION_PADDING + 2) * 2,
        shape.height + (SELECTION_PADDING + 2) * 2,
      )
    }
    ctx.restore()
  }

  /** A pointer arrow at the remote cursor with the Participant's name beside it. */
  private drawRemoteCursor(remote: RemoteView): void {
    if (remote.cursor === null) return
    const ctx = this.context
    const { x, y } = remote.cursor
    ctx.save()
    ctx.translate(x, y)
    ctx.beginPath()
    CURSOR_OUTLINE.forEach(([px, py], index) => {
      if (index === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    })
    ctx.closePath()
    ctx.fillStyle = remote.colour
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1
    ctx.fill()
    ctx.stroke()
    ctx.font = '12px system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    const label = remote.name
    const width = ctx.measureText(label).width + 8
    ctx.fillStyle = remote.colour
    ctx.fillRect(12, 14, width, 18)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, 16, 23)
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
