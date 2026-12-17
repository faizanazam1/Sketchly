import { describe, expect, it } from 'vitest'
import { handleAt, handlePoints, resizeBox, scaleBox } from './handles'

const box = { x: 100, y: 100, width: 200, height: 100 }

describe('resize handles', () => {
  it('places eight handles on the corners and edge midpoints', () => {
    const points = handlePoints(box)
    expect(points.nw).toEqual({ x: 100, y: 100 })
    expect(points.se).toEqual({ x: 300, y: 200 })
    expect(points.n).toEqual({ x: 200, y: 100 })
    expect(points.w).toEqual({ x: 100, y: 150 })
  })

  it('finds the handle under a point and nothing away from the handles', () => {
    expect(handleAt(box, { x: 301, y: 199 })).toBe('se')
    expect(handleAt(box, { x: 200, y: 150 })).toBeNull()
  })

  it('moves only the dragged edges, keeping the opposite edges fixed', () => {
    expect(resizeBox(box, 'se', 50, 20)).toEqual({ x: 100, y: 100, width: 250, height: 120 })
    expect(resizeBox(box, 'nw', 50, 20)).toEqual({ x: 150, y: 120, width: 150, height: 80 })
    expect(resizeBox(box, 'e', 50, 999)).toEqual({ x: 100, y: 100, width: 250, height: 100 })
  })

  it('stops at the minimum size instead of flipping', () => {
    const shrunk = resizeBox(box, 'se', -1000, -1000)
    expect(shrunk.width).toBeGreaterThanOrEqual(1)
    expect(shrunk.height).toBeGreaterThanOrEqual(1)
    expect(shrunk.x).toBe(100)
    expect(shrunk.y).toBe(100)
  })

  it('scales a Shape proportionally from one selection frame to another', () => {
    const from = { x: 0, y: 0, width: 100, height: 100 }
    const to = { x: 0, y: 0, width: 200, height: 50 }
    expect(scaleBox({ x: 50, y: 50, width: 10, height: 20 }, from, to)).toEqual({
      x: 100,
      y: 25,
      width: 20,
      height: 10,
    })
  })
})
