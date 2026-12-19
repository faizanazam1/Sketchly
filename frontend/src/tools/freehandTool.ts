import { DEFAULT_STYLE } from '../board/BoardModel'
import type { FreehandPoint } from '../board/types'
import { type Gesture, type Overlay, type PointerSample, type ToolContext, type ToolDefinition } from './types'

/** Smallest side, in Board units, that counts as a stroke; a press without movement commits nothing. */
const MIN_SIZE = 1

/**
 * Draws a freehand stroke. The points are kept locally while the pointer is down (shown as the
 * draft) and written as one Commit on release. Nothing is written before release.
 */
class FreehandGesture implements Gesture {
  private readonly points: FreehandPoint[]

  constructor(
    private readonly context: ToolContext,
    start: PointerSample,
  ) {
    this.points = [toPoint(start)]
  }

  move(point: PointerSample): void {
    this.points.push(toPoint(point))
  }

  /** The stroke colour and width chosen in the Style panel, or the Board defaults. */
  private get style(): { strokeColor: string; strokeWidth: number } {
    return {
      strokeColor: this.context.newShapeStyle.strokeColor ?? DEFAULT_STYLE.strokeColor,
      strokeWidth: this.context.newShapeStyle.strokeWidth ?? DEFAULT_STYLE.strokeWidth,
    }
  }

  release(point: PointerSample): void {
    // A pen reports pressure 0 on pointer up. The final point keeps the pressure it had while drawing.
    const last = this.points[this.points.length - 1]
    this.points.push([point.x, point.y, last[2]])
    const extent = extentOf(this.points)
    if (extent.width < MIN_SIZE && extent.height < MIN_SIZE) return
    const { strokeColor, strokeWidth } = this.style
    this.context.board.createShape({ kind: 'freehand', points: this.points, strokeColor, strokeWidth })
  }

  cancel(): void {
    // Nothing was written, so there is nothing to undo.
  }

  get overlay(): Overlay {
    return {
      geometry: new Map(),
      outline: null,
      stroke: { points: this.points, ...this.style },
    }
  }
}

function toPoint(sample: PointerSample): FreehandPoint {
  return [sample.x, sample.y, sample.pressure]
}

/** Width and height of the points' bounding box. */
function extentOf(points: readonly FreehandPoint[]): { width: number; height: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { width: maxX - minX, height: maxY - minY }
}

/** Freehand is P (D is left free). */
export const freehandTool: ToolDefinition<'freehand'> = {
  id: 'freehand',
  label: 'Freehand',
  shortcut: 'p',
  showsSelection: false,
  start: (context, point) => new FreehandGesture(context, point),
}
