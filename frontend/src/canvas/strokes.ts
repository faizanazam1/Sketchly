import { getStroke } from 'perfect-freehand'
import { strokeSize } from '../board/freehand'
import type { FreehandPoint } from '../board/types'

/**
 * The outline polygon of a freehand stroke, in Board coordinates.
 *
 * Pen pressure drives the thickness when the points carry varied pressure. A stroke with constant
 * pressure (mouse and touch report 0.5) has its pressure simulated from drawing speed instead.
 * `complete` is false while the stroke is still being drawn.
 */
export function strokeOutline(points: readonly FreehandPoint[], strokeWidth: number, complete: boolean): [number, number][] {
  if (points.length === 0) return []
  const varied = points.some(([, , pressure]) => pressure !== points[0][2])
  return getStroke(
    points.map(([x, y, pressure]) => ({ x, y, pressure })),
    {
      size: strokeSize(strokeWidth),
      thinning: 0.5,
      smoothing: 0.5,
      streamline: 0.5,
      simulatePressure: !varied,
      last: complete,
    },
  ) as [number, number][]
}

/** The stroke outline as a Path2D, for filling on a Canvas 2D context. */
export function strokePath(points: readonly FreehandPoint[], strokeWidth: number, complete: boolean): Path2D {
  const path = new Path2D()
  const outline = strokeOutline(points, strokeWidth, complete)
  if (outline.length === 0) return path
  path.moveTo(outline[0][0], outline[0][1])
  for (let i = 1; i < outline.length; i++) path.lineTo(outline[i][0], outline[i][1])
  path.closePath()
  return path
}
