import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { BoardModel } from './BoardModel'

/** Exchange full state both ways, as a sync provider would. */
function exchange(a: BoardModel, b: BoardModel): void {
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
}

const box = { kind: 'rectangle' as const, x: 0, y: 0, width: 10, height: 10 }

function idsOf(model: BoardModel): string[] {
  return model.getShapes().map((shape) => shape.id)
}

describe('BoardModel stacking order', () => {
  it('bringToFront moves Shapes above every other Shape and keeps their relative order', () => {
    const board = new BoardModel()
    const a = board.createShape(box)
    const b = board.createShape(box)
    const c = board.createShape(box)
    const d = board.createShape(box)

    board.bringToFront([c, a])
    expect(idsOf(board)).toEqual([b, d, a, c])
  })

  it('sendToBack moves Shapes below every other Shape and keeps their relative order', () => {
    const board = new BoardModel()
    const a = board.createShape(box)
    const b = board.createShape(box)
    const c = board.createShape(box)
    const d = board.createShape(box)

    board.sendToBack([d, b])
    expect(idsOf(board)).toEqual([b, d, a, c])
  })

  it('a Shape already at the front stays there after bringToFront, and new Shapes go above it', () => {
    const board = new BoardModel()
    const a = board.createShape(box)
    const b = board.createShape(box)

    board.bringToFront([b])
    expect(idsOf(board)).toEqual([a, b])
    const c = board.createShape(box)
    expect(idsOf(board)).toEqual([a, b, c])
  })

  it('a stacking change is one Commit: one undo step restores the order', () => {
    const board = new BoardModel()
    const a = board.createShape(box)
    const b = board.createShape(box)
    const c = board.createShape(box)

    board.bringToFront([a, b])
    expect(idsOf(board)).toEqual([c, a, b])
    board.undo()
    expect(idsOf(board)).toEqual([a, b, c])
  })

  it('ignores IDs that are not on the Board, and does nothing for an empty list', () => {
    const board = new BoardModel()
    const a = board.createShape(box)
    const b = board.createShape(box)
    const before = board.fingerprint()

    board.bringToFront(['missing'])
    board.sendToBack([])
    expect(idsOf(board)).toEqual([a, b])
    expect(board.fingerprint()).toBe(before)
  })

  it('a stacking change made by one copy reaches the other copy in the same order', () => {
    const first = new BoardModel()
    const second = new BoardModel()
    const a = first.createShape(box)
    const b = first.createShape(box)
    exchange(first, second)

    second.sendToBack([b])
    exchange(first, second)
    expect(idsOf(first)).toEqual([b, a])
    expect(idsOf(second)).toEqual([b, a])
  })

  it('concurrent bringToFront of different Shapes converges to the same order on both copies', () => {
    const first = new BoardModel()
    const second = new BoardModel()
    const a = first.createShape(box)
    const b = first.createShape(box)
    const c = first.createShape(box)
    exchange(first, second)

    // Both copies generate keys above the same maximum, so their new keys can be equal.
    // Equal keys are ordered by Shape ID, which both copies agree on.
    first.bringToFront([a])
    second.bringToFront([c])
    exchange(first, second)

    expect(idsOf(first)).toEqual(idsOf(second))
    expect(first.fingerprint()).toBe(second.fingerprint())
    expect(new Set(idsOf(first))).toEqual(new Set([a, b, c]))
    expect(idsOf(first).slice(0, 1)).toEqual([b])
  })
})
