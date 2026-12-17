import type { Box, Shape } from '../board/types'

/** Draws Shapes and an optional in-progress outline. Stateless apart from its context. */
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

  draw(shapes: readonly Shape[], preview: Box | null): void {
    const ctx = this.context
    ctx.clearRect(0, 0, this.canvas.clientWidth, this.canvas.clientHeight)
    for (const shape of shapes) {
      if (shape.kind === 'rectangle') this.drawRectangle(shape)
    }
    if (preview) {
      ctx.save()
      ctx.setLineDash([6, 4])
      ctx.strokeStyle = '#4a7bd0'
      ctx.lineWidth = 1
      ctx.strokeRect(preview.x, preview.y, preview.width, preview.height)
      ctx.restore()
    }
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
}
