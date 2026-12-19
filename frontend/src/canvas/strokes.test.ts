import { describe, expect, it } from 'vitest'
import type { FreehandPoint } from '../board/types'
import { strokeOutline } from './strokes'

/** A horizontal stroke from x 0 to x 200, sampled every 10 units, with the given pressure per x. */
function horizontal(pressureAt: (x: number) => number): FreehandPoint[] {
  const points: FreehandPoint[] = []
  for (let x = 0; x <= 200; x += 10) points.push([x, 0, pressureAt(x)])
  return points
}

/** The vertical extent of the outline near a given x: how thick the stroke is there. */
function thicknessAt(outline: readonly (readonly [number, number])[], x: number): number {
  const ys = outline.filter(([px]) => Math.abs(px - x) <= 5).map(([, py]) => py)
  return Math.max(...ys) - Math.min(...ys)
}

describe('strokeOutline', () => {
  it('is wider where pen pressure is higher', () => {
    const outline = strokeOutline(
      horizontal((x) => (x < 100 ? 0.1 : 0.9)),
      2,
      true,
    )

    expect(outline.length).toBeGreaterThan(0)
    const light = thicknessAt(outline, 50)
    const heavy = thicknessAt(outline, 150)
    expect(light).toBeGreaterThan(0)
    expect(heavy).toBeGreaterThan(light * 1.5)
  })

  it('returns no outline for no points', () => {
    expect(strokeOutline([], 2, true)).toEqual([])
  })
})
