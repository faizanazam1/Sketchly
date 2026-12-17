import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import { Camera, MAX_ZOOM, MIN_ZOOM, boardToScreen, screenToBoard } from './Camera'

const finite = (min: number, max: number) => fc.double({ min, max, noNaN: true })

describe('Camera', () => {
  it('starts at the identity: screen and Board coordinates match', () => {
    const camera = new Camera()
    expect(camera.state).toEqual({ x: 0, y: 0, zoom: 1 })
    expect(screenToBoard(camera.state, { x: 30, y: 40 })).toEqual({ x: 30, y: 40 })
  })

  it('round-trips screen -> Board -> screen for any camera', () => {
    fc.assert(
      fc.property(
        finite(-5000, 5000),
        finite(-5000, 5000),
        finite(MIN_ZOOM, MAX_ZOOM),
        finite(-2000, 2000),
        finite(-2000, 2000),
        (x, y, zoom, px, py) => {
          const state = { x, y, zoom }
          const board = screenToBoard(state, { x: px, y: py })
          const back = boardToScreen(state, board)
          expect(back.x).toBeCloseTo(px, 6)
          expect(back.y).toBeCloseTo(py, 6)
        },
      ),
    )
  })

  it('keeps the Board point under the cursor fixed when zooming', () => {
    fc.assert(
      fc.property(
        finite(-500, 500),
        finite(-500, 500),
        finite(MIN_ZOOM, MAX_ZOOM),
        finite(0, 1200),
        finite(0, 800),
        finite(MIN_ZOOM, MAX_ZOOM),
        (x, y, zoom, ax, ay, target) => {
          const camera = new Camera()
          camera.set({ x, y, zoom })
          const anchor = { x: ax, y: ay }
          const before = screenToBoard(camera.state, anchor)
          camera.zoomAt(anchor, target)
          const after = screenToBoard(camera.state, anchor)
          expect(after.x).toBeCloseTo(before.x, 6)
          expect(after.y).toBeCloseTo(before.y, 6)
          expect(camera.state.zoom).toBeCloseTo(target, 12)
        },
      ),
    )
  })

  it('clamps zoom to the allowed range', () => {
    const camera = new Camera()
    camera.zoomAt({ x: 0, y: 0 }, 1000)
    expect(camera.state.zoom).toBe(MAX_ZOOM)
    camera.zoomAt({ x: 0, y: 0 }, 0)
    expect(camera.state.zoom).toBe(MIN_ZOOM)
    camera.set({ x: 0, y: 0, zoom: Number.NaN })
    expect(camera.state.zoom).toBe(1)
  })

  it('pans so that content follows the pointer, in screen pixels', () => {
    const camera = new Camera()
    camera.set({ x: 0, y: 0, zoom: 2 })
    const point = { x: 100, y: 100 }
    const before = screenToBoard(camera.state, point)
    camera.panBy(40, -20)
    // Dragging the content 40px right at zoom 2 moves the view by 20 Board units.
    expect(camera.state.x).toBeCloseTo(-20)
    expect(camera.state.y).toBeCloseTo(10)
    const shifted = boardToScreen(camera.state, before)
    expect(shifted.x).toBeCloseTo(point.x + 40)
    expect(shifted.y).toBeCloseTo(point.y - 20)
  })

  it('reports Board units per pixel as the inverse of zoom', () => {
    const camera = new Camera()
    camera.set({ x: 0, y: 0, zoom: 4 })
    expect(camera.unitsPerPixel).toBeCloseTo(0.25)
  })
})
