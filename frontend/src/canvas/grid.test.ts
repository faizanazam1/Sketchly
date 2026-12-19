import { describe, expect, it, vi } from 'vitest'
import { IDENTITY_CAMERA, type CameraState } from './Camera'
import { GRID_SPACING, gridStep, paintGrid } from './grid'

/** Counts the 1-device-pixel dots a grid paints into a clip. */
function paintedDots(camera: CameraState, area: { x: number; y: number; width: number; height: number }, ratio = 1) {
  const rects: Array<[number, number, number, number]> = []
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    fill: vi.fn(),
    fillStyle: '',
    rect: vi.fn((x: number, y: number, w: number, h: number) => rects.push([x, y, w, h])),
  }
  paintGrid(ctx as unknown as CanvasRenderingContext2D, camera, area, ratio)
  return { rects, fills: ctx.fill.mock.calls.length, transforms: ctx.setTransform.mock.calls }
}

describe('gridStep', () => {
  it('uses the base spacing while dots are at least 12 screen pixels apart', () => {
    expect(gridStep(1)).toBe(GRID_SPACING)
    expect(gridStep(0.5)).toBe(GRID_SPACING)
  })

  it('doubles the step while the dots would be closer than 12 pixels', () => {
    expect(gridStep(0.4)).toBe(48) // 24 * 0.4 = 9.6 px, 48 * 0.4 = 19.2 px
    expect(gridStep(0.25)).toBe(48) // 48 * 0.25 = 12 px is not closer than 12 px
    expect(gridStep(0.2)).toBe(96)
  })

  it('draws nothing once the step would exceed four times the base spacing', () => {
    expect(gridStep(0.125)).toBe(96)
    expect(gridStep(0.12)).toBeNull()
    expect(gridStep(0.1)).toBeNull()
  })
})

describe('paintGrid', () => {
  it('paints one batched fill of 1 px dots on the Board spacing at 1x', () => {
    const { rects, fills } = paintedDots(IDENTITY_CAMERA, { x: 0, y: 0, width: 97, height: 49 })
    expect(fills).toBe(1)
    // Board grid lines at 0, 24, 48, 72, 96 across and 0, 24, 48 down, on device pixels (a dot at the far edge is outside the area).
    const xs = new Set(rects.map(([x]) => x))
    const ys = new Set(rects.map(([, y]) => y))
    expect([...xs].sort((a, b) => a - b)).toEqual([0, 24, 48, 72, 96])
    expect([...ys].sort((a, b) => a - b)).toEqual([0, 24, 48])
    expect(rects.every(([, , w, h]) => w === 1 && h === 1)).toBe(true)
  })

  it('follows pan and zoom', () => {
    const { rects } = paintedDots({ x: 30, y: 0, zoom: 2 }, { x: 0, y: 0, width: 200, height: 10 })
    // Board x = 48 is at screen (48 - 30) * 2 = 36.
    expect(rects.map(([x]) => x)).toContain(36)
    expect(rects.every(([x]) => x >= 0 && x < 200)).toBe(true)
  })

  it('draws every second dot when zoomed out to 0.25 and none below the cut-off', () => {
    const spaced = paintedDots({ x: 0, y: 0, zoom: 0.25 }, { x: 0, y: 0, width: 200, height: 200 })
    const xs = [...new Set(spaced.rects.map(([x]) => x))].sort((a, b) => a - b)
    expect(xs[1] - xs[0]).toBe(12) // 48 Board units * 0.25
    expect(paintedDots({ x: 0, y: 0, zoom: 0.1 }, { x: 0, y: 0, width: 200, height: 200 }).rects).toHaveLength(0)
  })

  it('rounds dots to device pixels at a 2x ratio', () => {
    const { rects } = paintedDots(IDENTITY_CAMERA, { x: 0, y: 0, width: 50, height: 10 }, 2)
    expect(rects.every(([x, y, w, h]) => Number.isInteger(x) && Number.isInteger(y) && w === 2 && h === 2)).toBe(true)
  })
})
