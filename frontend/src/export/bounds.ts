import { paintedBounds } from '../canvas/Renderer'
import type { Shape } from '../board/types'

/** Space, in Board units, between the exported Shapes and the edge of the image. */
export const EXPORT_PADDING = 16

/** A whole-unit rectangle in Board coordinates: the exported area, which is also the SVG viewBox. */
export interface ExportArea {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * The Shapes an export covers: those named in `shapeIds` when there are any, otherwise the whole
 * Board. Stacking order is kept.
 */
export function shapesToExport(shapes: readonly Shape[], shapeIds?: readonly string[]): readonly Shape[] {
  if (!shapeIds || shapeIds.length === 0) return shapes
  const wanted = new Set(shapeIds)
  return shapes.filter((shape) => wanted.has(shape.id))
}

/**
 * The area that holds every given Shape's painted bounds, plus padding. Edges are rounded
 * outward to whole Board units, so a 2x PNG is exactly twice the pixel size of a 1x one.
 */
export function exportArea(shapes: readonly Shape[]): ExportArea {
  if (shapes.length === 0) throw new Error('Nothing to export')
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const shape of shapes) {
    const box = paintedBounds(shape)
    minX = Math.min(minX, box.x)
    minY = Math.min(minY, box.y)
    maxX = Math.max(maxX, box.x + box.width)
    maxY = Math.max(maxY, box.y + box.height)
  }
  const x = Math.floor(minX) - EXPORT_PADDING
  const y = Math.floor(minY) - EXPORT_PADDING
  return {
    x,
    y,
    width: Math.ceil(maxX) + EXPORT_PADDING - x,
    height: Math.ceil(maxY) + EXPORT_PADDING - y,
  }
}
