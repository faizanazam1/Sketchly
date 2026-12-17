import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { BoardModel } from './BoardModel'
import type { FreehandPoint, Shape } from './types'

/** Exchange full state both ways, as a sync provider would. */
function exchange(a: BoardModel, b: BoardModel): void {
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
}

/** The stored points of a freehand Shape, or undefined for anything else. */
function pointsOf(shape: Shape | undefined): readonly FreehandPoint[] | undefined {
  return shape?.kind === 'freehand' ? shape.points : undefined
}

/** A horizontal stroke from (0, 0) to (100, 0) at constant pressure. */
const flatStroke = [
  [0, 0, 0.5],
  [100, 0, 0.5],
] as const

describe('freehand strokes in the Board model', () => {
  it('stores points rounded to 0.01 with pressure, relative to the box, and derives the box', () => {
    const board = new BoardModel()
    const id = board.createShape({
      kind: 'freehand',
      points: [
        [10.123, 20.456, 0.123456],
        [30.004, 40.999, 0.5],
      ],
    })

    const shape = board.getShape(id)
    expect(shape).toMatchObject({ kind: 'freehand', x: 10.12, y: 20.46, width: 19.88, height: 20.54 })
    expect(pointsOf(shape)).toEqual([
      [0, 0, 0.12],
      [19.88, 20.54, 0.5],
    ])
  })

  it('clamps pressure to 0..1 when storing', () => {
    const board = new BoardModel()
    const id = board.createShape({
      kind: 'freehand',
      points: [
        [0, 0, 1.7],
        [5, 5, -0.2],
      ],
    })

    const shape = board.getShape(id)
    expect(pointsOf(shape)?.map((point) => point[2])).toEqual([1, 0])
  })

  it('is one Commit: one undo removes the whole stroke', () => {
    const board = new BoardModel()
    board.createShape({ kind: 'freehand', points: [...flatStroke] })
    expect(board.getShapes()).toHaveLength(1)

    board.undo()
    expect(board.getShapes()).toHaveLength(0)
    expect(board.canUndo()).toBe(false)
  })

  it('refuses input with no finite points', () => {
    const board = new BoardModel()
    expect(() => board.createShape({ kind: 'freehand', points: [] })).toThrow()
    expect(() => board.createShape({ kind: 'freehand', points: [[Number.NaN, 0, 0.5]] })).toThrow()
    expect(board.getShapes()).toHaveLength(0)
  })

  it('skips malformed stored points and drops a stroke with none left', () => {
    const board = new BoardModel()
    const id = board.createShape({ kind: 'freehand', points: [...flatStroke] })
    const entry = board.doc.getMap('shapes').get(id) as Y.Map<unknown>
    entry.set('points', [[0, 0, 0.5], 'junk', [1, 2], [Number.NaN, 0, 0.5], [5, 5, 2], [100, 0, 0.5]])

    const shape = board.getShape(id)
    expect(pointsOf(shape)).toEqual([
      [0, 0, 0.5],
      [100, 0, 0.5],
    ])

    entry.set('points', 'not a list')
    expect(board.getShape(id)).toBeUndefined()
    expect(board.getShapes()).toHaveLength(0)
  })

  it('syncs the rounded points and pressure to another copy', () => {
    const a = new BoardModel()
    const b = new BoardModel()
    const id = a.createShape({
      kind: 'freehand',
      points: [
        [3.3333, 4.4444, 0.25],
        [9.9999, 1.005, 0.75],
      ],
    })
    exchange(a, b)

    expect(b.getShape(id)).toEqual(a.getShape(id))
    expect(pointsOf(b.getShape(id))).toEqual([
      [0, 3.44, 0.25],
      [6.67, 0, 0.75],
    ])
  })

  it('moving changes x and y only; resizing scales the stroke and keeps its stored points', () => {
    const board = new BoardModel()
    const id = board.createShape({ kind: 'freehand', points: [...flatStroke] })
    const stored = board.getShape(id)
    if (stored?.kind !== 'freehand') throw new Error('expected a freehand Shape')

    board.transformShapes([{ id, x: 50, y: 60, width: 100, height: 0 }])
    expect(board.getShape(id)).toMatchObject({ x: 50, y: 60, width: 100 })
    expect(pointsOf(board.getShape(id))).toEqual(stored.points)

    board.transformShapes([{ id, x: 50, y: 60, width: 200, height: 0 }])
    expect(pointsOf(board.getShape(id))).toEqual(stored.points)
    // The stroke now runs from x 50 to x 250 along y 60, so a point near its far end is hit.
    expect(board.shapesAtPoint({ x: 240, y: 60 }).map((shape) => shape.id)).toEqual([id])
    expect(board.shapesAtPoint({ x: 140, y: 60 }).map((shape) => shape.id)).toEqual([id])
  })

  it('is hit near its outline, not anywhere in its box', () => {
    const board = new BoardModel()
    const id = board.createShape({
      kind: 'freehand',
      points: [
        [0, 0, 0.5],
        [100, 100, 0.5],
      ],
    })

    expect(board.shapesAtPoint({ x: 50, y: 50 }).map((shape) => shape.id)).toEqual([id])
    expect(board.shapesAtPoint({ x: 95, y: 5 })).toEqual([])
  })
})
