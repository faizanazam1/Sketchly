import type { ShapeInput } from '../board/types'

const COLUMNS = 100
const PITCH = 14
const SIZE = 10

/**
 * A dense grid of rectangles for performance checks, used only by the development build
 * (`/board?stress=N#<secret>`). Shape N sits at column N % 100, row N / 100.
 */
export function stressRectangles(count: number): ShapeInput[] {
  return Array.from({ length: count }, (_, index) => ({
    kind: 'rectangle' as const,
    x: (index % COLUMNS) * PITCH,
    y: Math.floor(index / COLUMNS) * PITCH,
    width: SIZE,
    height: SIZE,
  }))
}
