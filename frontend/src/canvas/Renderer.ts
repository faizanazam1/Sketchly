import { boxesOverlap, inflate } from '../board/geometry'
import type { Box, Shape } from '../board/types'
import { type CameraState, screenBoxToBoard } from './Camera'
import { HANDLE_SIZE, handlePoints } from './handles'

/** Everything the renderer draws for one frame. The renderer holds no state of its own. */
export interface Scene {
  readonly shapes: readonly Shape[]
  readonly selectedIds: ReadonlySet<string>
  /** Bounding box of the selection, drawn with resize handles. Null when no selection is shown. */
  readonly selectionBounds: Box | null
  /** A dashed outline: a rectangle Preview or a selection box. */
  readonly outline: Box | null
}

/** Where the scene is painted: the camera, and the screen rectangle (CSS pixels) to repaint. */
export interface PaintView {
  readonly camera: CameraState
  /** Null repaints the whole canvas. Otherwise only this rectangle is cleared and repainted. */
  readonly clip: Box | null
}

const SELECTION_COLOR = '#4a7bd0'
/**
 * Extra CSS pixels added when choosing which Shapes to draw, so that anti-aliasing that spills
 * a little past a Shape's painted bounds is still drawn inside a repaint rectangle.
 */
const CULL_SLACK_PX = 2
/** Gap between a selected Shape and its outline, in CSS pixels. */
const SELECTION_PADDING = 3

/**
 * The box a Shape paints into, in Board units, including its stroke. Used for culling and for
 * change detection. A kind whose drawing reaches beyond its box extends this function.
 */
export function paintedBounds(shape: Shape): Box {
  const half = shape.strokeWidth / 2
  return {
    x: shape.x - half,
    y: shape.y - half,
    width: shape.width + shape.strokeWidth,
    height: shape.height + shape.strokeWidth,
  }
}

/** Round a CSS-pixel rectangle outward to whole device pixels, so its edges are not anti-aliased. */
export function snapToDevicePixels(box: Box, ratio: number): Box {
  const left = Math.floor(box.x * ratio) / ratio
  const top = Math.floor(box.y * ratio) / ratio
  const right = Math.ceil((box.x + box.width) * ratio) / ratio
  const bottom = Math.ceil((box.y + box.height) * ratio) / ratio
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Draws Shapes, the selection and an optional dashed outline on a Canvas 2D context.
 * Shapes are drawn in Board coordinates under a camera transform. Overlays are sized in CSS
 * pixels: their line widths, paddings and handles are divided by the zoom.
 */
export class Renderer {
  private readonly context: CanvasRenderingContext2D
  private ratio = 1

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D is not available')
    this.context = context
  }

  /** Size the backing store to the element's CSS size, scaled for the device pixel ratio. */
  resize(): void {
    this.ratio = window.devicePixelRatio || 1
    this.canvas.width = Math.round(this.canvas.clientWidth * this.ratio)
    this.canvas.height = Math.round(this.canvas.clientHeight * this.ratio)
  }

  /**
   * Paint the scene. Only the clip rectangle is cleared and repainted, and only Shapes that
   * intersect it are drawn. Returns the number of Shapes drawn.
   */
  draw(scene: Scene, view: PaintView): number {
    const ctx = this.context
    const { camera, clip } = view
    const zoom = camera.zoom
    const ratio = this.ratio
    const viewport = { x: 0, y: 0, width: this.canvas.clientWidth, height: this.canvas.clientHeight }
    const area = clip ? snapToDevicePixels(clip, ratio) : viewport

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(area.x, area.y, area.width, area.height)
    ctx.clip()
    ctx.clearRect(area.x, area.y, area.width, area.height)
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, -camera.x * zoom * ratio, -camera.y * zoom * ratio)

    const unit = 1 / zoom
    const region = inflate(screenBoxToBoard(camera, area), CULL_SLACK_PX * unit)
    let drawn = 0
    for (const shape of scene.shapes) {
      if (!boxesOverlap(paintedBounds(shape), region)) continue
      drawn += 1
      if (shape.kind === 'rectangle') this.drawRectangle(shape)
    }
    for (const shape of scene.shapes) {
      if (scene.selectedIds.has(shape.id) && boxesOverlap(paintedBounds(shape), region)) {
        this.drawSelectedOutline(shape, unit)
      }
    }
    if (scene.selectionBounds && boxesOverlap(scene.selectionBounds, region)) {
      this.drawHandles(scene.selectionBounds, unit)
    }
    if (scene.outline && boxesOverlap(scene.outline, region)) this.drawDashed(scene.outline, unit)
    ctx.restore()
    return drawn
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

  private drawSelectedOutline(shape: Shape, unit: number): void {
    const ctx = this.context
    const pad = SELECTION_PADDING * unit
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = unit
    ctx.strokeRect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2)
    ctx.restore()
  }

  private drawHandles(bounds: Box, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = unit
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height)
    ctx.fillStyle = '#ffffff'
    const size = HANDLE_SIZE * unit
    const half = size / 2
    for (const point of Object.values(handlePoints(bounds))) {
      ctx.fillRect(point.x - half, point.y - half, size, size)
      ctx.strokeRect(point.x - half, point.y - half, size, size)
    }
    ctx.restore()
  }

  private drawDashed(box: Box, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.setLineDash([6 * unit, 4 * unit])
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = unit
    ctx.strokeRect(box.x, box.y, box.width, box.height)
    ctx.restore()
  }
}
