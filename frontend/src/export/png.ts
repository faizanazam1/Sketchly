import type { Shape } from '../board/types'
import { paintShape } from '../canvas/paint'
import type { ExportArea } from './bounds'

/** The largest side, in pixels, that a browser canvas can hold. */
const MAX_SIDE_PX = 16384
/** The largest area, in pixels, that a browser canvas can hold (Chrome's limit). */
const MAX_AREA_PX = 268_435_456

/**
 * A PNG of the given Shapes, drawn onto an offscreen canvas with the same per-Shape code as the
 * on-screen Renderer. `area` (Board units) maps to the image: its top-left corner is at (0, 0).
 */
export async function renderPng(
  shapes: readonly Shape[],
  area: ExportArea,
  options: { readonly background: boolean; readonly backgroundColor?: string; readonly scale: 1 | 2 },
): Promise<Blob> {
  const width = area.width * options.scale
  const height = area.height * options.scale
  if (width > MAX_SIDE_PX || height > MAX_SIDE_PX || width * height > MAX_AREA_PX) {
    throw new Error('This Board is too large to export as PNG at this scale. Try SVG, or select fewer Shapes.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available')
  paintExport(ctx, shapes, area, { ...options, width, height })
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The PNG could not be encoded')
  return blob
}

/**
 * Paints an export onto a context of `width` x `height` pixels. Only the Shapes are painted: no
 * grid and no selection, handles or other UI. Exposed for tests.
 */
export function paintExport(
  ctx: CanvasRenderingContext2D,
  shapes: readonly Shape[],
  area: ExportArea,
  options: {
    readonly background: boolean
    readonly backgroundColor?: string
    readonly scale: 1 | 2
    readonly width: number
    readonly height: number
  },
): void {
  if (options.background) {
    ctx.fillStyle = options.backgroundColor ?? '#ffffff'
    ctx.fillRect(0, 0, options.width, options.height)
  }
  ctx.setTransform(options.scale, 0, 0, options.scale, -area.x * options.scale, -area.y * options.scale)
  for (const shape of shapes) paintShape(ctx, shape, null)
}
