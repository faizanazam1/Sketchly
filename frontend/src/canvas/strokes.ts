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
      thinning: 0.55,
      smoothing: 0.6,
      streamline: 0.45,
      // A sine ease lifts light pressure a little, so a soft touch still leaves an even line.
      easing: (t) => Math.sin((t * Math.PI) / 2),
      start: { cap: true, taper: 0 },
      end: { cap: true, taper: 0 },
      simulatePressure: !varied,
      last: complete,
    },
  ) as [number, number][]
}

/**
 * SVG path data for an outline, drawn as quadratic curves through the midpoints between its points
 * rather than straight segments, so the stroke's edge is smooth at any zoom. Coordinates go through
 * `format` (the SVG export rounds them). Empty for no outline.
 */
export function outlinePathData(
  outline: readonly (readonly [number, number])[],
  format: (value: number) => string = String,
): string {
  if (outline.length === 0) return ''
  if (outline.length < 3) {
    return outline.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${format(x)} ${format(y)}`).join(' ') + ' Z'
  }
  const parts: string[] = []
  const [x0, y0] = outline[0]
  const [x1, y1] = outline[1]
  parts.push(`M${format(x0)} ${format(y0)}`)
  parts.push(`Q${format(x1)} ${format(y1)} ${format((x1 + outline[2][0]) / 2)} ${format((y1 + outline[2][1]) / 2)}`)
  for (let i = 2; i < outline.length - 1; i++) {
    const [ax, ay] = outline[i]
    const [bx, by] = outline[i + 1]
    parts.push(`T${format((ax + bx) / 2)} ${format((ay + by) / 2)}`)
  }
  return parts.join(' ') + ' Z'
}

/** The stroke outline as a Path2D, for filling on a Canvas 2D context. */
export function strokePath(points: readonly FreehandPoint[], strokeWidth: number, complete: boolean): Path2D {
  const outline = strokeOutline(points, strokeWidth, complete)
  if (outline.length === 0) return new Path2D()
  return new Path2D(outlinePathData(outline))
}
