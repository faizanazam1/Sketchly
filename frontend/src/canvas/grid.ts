import type { Box } from '../board/types'
import { type CameraState, screenBoxToBoard } from './Camera'
import { canvasPalette } from './palette'

/** Board units between dots at full detail. */
export const GRID_SPACING = 24
/** Dots closer than this many screen pixels are thinned by doubling the step. */
export const GRID_MIN_SCREEN_SPACING = 12
/** The step is never more than this many times the base spacing; beyond it no dots are drawn. */
export const GRID_MAX_STEP_FACTOR = 4

/**
 * Board units between grid dots at this zoom: the base spacing, doubled while the dots would be
 * closer than GRID_MIN_SCREEN_SPACING. Null when even the largest step is too dense to draw.
 */
export function gridStep(zoom: number): number | null {
  const largest = GRID_SPACING * GRID_MAX_STEP_FACTOR
  let step = GRID_SPACING
  while (step * zoom < GRID_MIN_SCREEN_SPACING) {
    step *= 2
    if (step > largest) return null
  }
  return step
}

/**
 * Paint the dot grid in screen space over `area` (CSS pixels). It is one batched fill of 1-pixel
 * dots, rounded to device pixels so they stay crisp. Call it after clearing and before the Shapes.
 */
export function paintGrid(ctx: CanvasRenderingContext2D, camera: CameraState, area: Box, ratio: number): void {
  const step = gridStep(camera.zoom)
  if (step === null) return
  const { zoom } = camera
  const size = Math.max(1, Math.round(ratio))
  const top = area.y * ratio
  const left = area.x * ratio
  const bottom = (area.y + area.height) * ratio
  const right = (area.x + area.width) * ratio
  // Grid lines k * step (Board units) that can fall inside the area, then clipped to device pixels.
  const board = screenBoxToBoard(camera, area)
  const firstX = Math.floor(board.x / step)
  const lastX = Math.ceil((board.x + board.width) / step)
  const firstY = Math.floor(board.y / step)
  const lastY = Math.ceil((board.y + board.height) / step)
  const deviceX = (k: number) => Math.round((k * step - camera.x) * zoom * ratio)
  const deviceY = (k: number) => Math.round((k * step - camera.y) * zoom * ratio)

  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = canvasPalette().border
  ctx.beginPath()
  for (let ky = firstY; ky <= lastY; ky++) {
    const dy = deviceY(ky)
    if (dy < top || dy + size > bottom) continue
    for (let kx = firstX; kx <= lastX; kx++) {
      const dx = deviceX(kx)
      if (dx < left || dx + size > right) continue
      ctx.rect(dx, dy, size, size)
    }
  }
  ctx.fill()
  ctx.restore()
}
