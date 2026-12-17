import type { Box, Point } from '../board/types'

/** Smallest and largest zoom: screen pixels per Board unit. */
export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 8

/**
 * A viewport onto the Board. `x` and `y` are the Board point at the canvas's top-left corner and
 * `zoom` is screen pixels per Board unit, so screen = (board - origin) * zoom.
 */
export interface CameraState {
  readonly x: number
  readonly y: number
  readonly zoom: number
}

export const IDENTITY_CAMERA: CameraState = { x: 0, y: 0, zoom: 1 }

export function clampZoom(zoom: number): number {
  if (Number.isNaN(zoom)) return 1
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function boardToScreen(camera: CameraState, point: Point): Point {
  return { x: (point.x - camera.x) * camera.zoom, y: (point.y - camera.y) * camera.zoom }
}

export function screenToBoard(camera: CameraState, point: Point): Point {
  return { x: point.x / camera.zoom + camera.x, y: point.y / camera.zoom + camera.y }
}

export function boardBoxToScreen(camera: CameraState, box: Box): Box {
  return {
    x: (box.x - camera.x) * camera.zoom,
    y: (box.y - camera.y) * camera.zoom,
    width: box.width * camera.zoom,
    height: box.height * camera.zoom,
  }
}

export function screenBoxToBoard(camera: CameraState, box: Box): Box {
  return {
    x: box.x / camera.zoom + camera.x,
    y: box.y / camera.zoom + camera.y,
    width: box.width / camera.zoom,
    height: box.height / camera.zoom,
  }
}

/**
 * One Participant's view of the Board. It is local state: never written to the Board and never
 * sent as Presence, so each tab keeps its own zoom and pan.
 */
export class Camera {
  private current: CameraState = IDENTITY_CAMERA

  get state(): CameraState {
    return this.current
  }

  /** Replace the whole state. The zoom is clamped to the allowed range. */
  set(state: CameraState): void {
    this.current = { x: state.x, y: state.y, zoom: clampZoom(state.zoom) }
  }

  /** Move the view by a screen-space distance in CSS pixels. Content follows the pointer. */
  panBy(dx: number, dy: number): void {
    const { x, y, zoom } = this.current
    this.current = { x: x - dx / zoom, y: y - dy / zoom, zoom }
  }

  /** Zoom so the Board point under `anchor` (screen CSS pixels) stays under it. */
  zoomAt(anchor: Point, zoom: number): void {
    const board = screenToBoard(this.current, anchor)
    const next = clampZoom(zoom)
    this.current = { x: board.x - anchor.x / next, y: board.y - anchor.y / next, zoom: next }
  }

  /** Board units covered by one CSS pixel. Handle sizes and hit tolerances are multiplied by it. */
  get unitsPerPixel(): number {
    return 1 / this.current.zoom
  }
}

export function sameCamera(a: CameraState | null, b: CameraState | null): boolean {
  return a !== null && b !== null && a.x === b.x && a.y === b.y && a.zoom === b.zoom
}
