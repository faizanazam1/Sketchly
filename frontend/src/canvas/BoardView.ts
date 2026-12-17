import type { BoardModel } from '../board/BoardModel'
import type { Box } from '../board/types'
import { RectangleTool, type Point } from '../tools/rectangleTool'
import { Renderer } from './Renderer'

/**
 * Wires one canvas to one Board model: redraws on change notifications and feeds
 * pointer events to the active tool. The camera is identity (no zoom or pan yet).
 */
export class BoardView {
  private readonly renderer: Renderer
  private readonly tool = new RectangleTool()
  private readonly unsubscribe: () => void
  private readonly controller = new AbortController()
  private frame: number | null = null
  private readonly resizeObserver: ResizeObserver

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly board: BoardModel,
  ) {
    this.renderer = new Renderer(canvas)
    this.renderer.resize()
    this.unsubscribe = board.subscribe(() => this.scheduleDraw())
    const signal = this.controller.signal
    canvas.addEventListener('pointerdown', this.onPointerDown, { signal })
    canvas.addEventListener('pointermove', this.onPointerMove, { signal })
    canvas.addEventListener('pointerup', this.onPointerUp, { signal })
    canvas.addEventListener('pointercancel', this.onPointerCancel, { signal })
    this.resizeObserver = new ResizeObserver(() => {
      this.renderer.resize()
      this.scheduleDraw()
    })
    this.resizeObserver.observe(canvas)
    this.scheduleDraw()
  }

  dispose(): void {
    this.controller.abort()
    this.unsubscribe()
    this.resizeObserver.disconnect()
    if (this.frame !== null) cancelAnimationFrame(this.frame)
    this.frame = null
  }

  private scheduleDraw(): void {
    if (this.frame !== null) return
    this.frame = requestAnimationFrame(() => {
      this.frame = null
      this.draw(this.tool.preview)
    })
  }

  private draw(preview: Box | null): void {
    this.renderer.draw(this.board.getShapes(), preview)
  }

  private pointAt(event: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    this.canvas.setPointerCapture(event.pointerId)
    this.tool.begin(this.pointAt(event))
    this.scheduleDraw()
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.canvas.hasPointerCapture(event.pointerId)) return
    this.tool.move(this.pointAt(event))
    this.scheduleDraw()
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (!this.canvas.hasPointerCapture(event.pointerId)) return
    this.canvas.releasePointerCapture(event.pointerId)
    this.tool.finish(this.board, this.pointAt(event))
    this.scheduleDraw()
  }

  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId)
    }
    this.tool.cancel()
    this.scheduleDraw()
  }
}
