import type { BoardModel } from '../board/BoardModel'
import type { Box } from '../board/types'

export interface Point {
  readonly x: number
  readonly y: number
}

/** Smallest side, in Board units, that counts as a rectangle; smaller gestures are ignored. */
const MIN_SIZE = 1

/**
 * Press, drag, release: the in-progress outline is a local Preview only, and releasing
 * commits exactly one rectangle (one Commit).
 */
export class RectangleTool {
  private start: Point | null = null
  private current: Point | null = null

  /** The outline to show while the pointer is down, or null. */
  get preview(): Box | null {
    return this.start && this.current ? boxBetween(this.start, this.current) : null
  }

  begin(point: Point): void {
    this.start = point
    this.current = point
  }

  move(point: Point): void {
    if (this.start) this.current = point
  }

  /** Finish the gesture and commit the rectangle if it has area. Returns its ID or null. */
  finish(board: BoardModel, point: Point): string | null {
    if (!this.start) return null
    this.current = point
    const box = boxBetween(this.start, point)
    this.cancel()
    if (box.width < MIN_SIZE || box.height < MIN_SIZE) return null
    return board.createShape({ kind: 'rectangle', ...box })
  }

  cancel(): void {
    this.start = null
    this.current = null
  }
}

function boxBetween(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
}
