import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { BoardModel } from './BoardModel'

/** Exchange full state both ways, as a sync provider would. */
function exchange(a: BoardModel, b: BoardModel): void {
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
}

const ellipse = { kind: 'ellipse' as const, x: 100, y: 100, width: 200, height: 100 }

describe('BoardModel ellipses', () => {
  it('creates an ellipse with its geometry and default style, and syncs it as an ellipse', () => {
    const first = new BoardModel()
    const second = new BoardModel()
    const id = first.createShape(ellipse)
    exchange(first, second)

    expect(second.getShape(id)).toMatchObject({ id, kind: 'ellipse', x: 100, y: 100, width: 200, height: 100 })
    expect(second.getShape(id)?.strokeColor).toBeTypeOf('string')
  })

  it('hit-tests the ellipse outline and interior, not the corners of its box', () => {
    const board = new BoardModel()
    const id = board.createShape(ellipse)

    // The centre and a point near the middle of the left edge are inside.
    expect(board.shapesAtPoint({ x: 200, y: 150 }).map((shape) => shape.id)).toEqual([id])
    expect(board.shapesAtPoint({ x: 102, y: 150 }).map((shape) => shape.id)).toEqual([id])
    // A corner of the bounding box is outside the ellipse.
    expect(board.shapesAtPoint({ x: 103, y: 103 })).toEqual([])
  })

  it('tolerates a few units beyond the outline', () => {
    const board = new BoardModel()
    const id = board.createShape(ellipse)

    expect(board.shapesAtPoint({ x: 96, y: 150 }).map((shape) => shape.id)).toEqual([id])
    expect(board.shapesAtPoint({ x: 90, y: 150 })).toEqual([])
  })

  it('still returns ellipses for box selection', () => {
    const board = new BoardModel()
    const id = board.createShape(ellipse)

    expect(board.shapesInRect({ x: 0, y: 0, width: 150, height: 150 }).map((shape) => shape.id)).toEqual([id])
  })
})
