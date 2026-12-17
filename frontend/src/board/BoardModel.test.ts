import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { BoardModel } from './BoardModel'

/** Exchange full state both ways, as a sync provider would. */
function exchange(a: BoardModel, b: BoardModel): void {
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
}

const rect = { kind: 'rectangle' as const, x: 10, y: 20, width: 100, height: 50 }

describe('BoardModel', () => {
  it('creates a rectangle with the given geometry and default style', () => {
    const board = new BoardModel()
    const id = board.createShape(rect)

    const shape = board.getShape(id)
    expect(shape).toMatchObject({ id, kind: 'rectangle', x: 10, y: 20, width: 100, height: 50 })
    expect(shape?.strokeColor).toBeTypeOf('string')
    expect(board.getShapes()).toEqual([shape])
  })

  it('lists Shapes in stacking order, newest on top', () => {
    const board = new BoardModel()
    const first = board.createShape(rect)
    const second = board.createShape({ ...rect, x: 500 })
    const third = board.createShape({ ...rect, x: 900 })

    expect(board.getShapes().map((shape) => shape.id)).toEqual([first, second, third])
  })

  it('returns undefined for an unknown Shape ID', () => {
    expect(new BoardModel().getShape('nope')).toBeUndefined()
  })

  it('notifies subscribers with the IDs of changed Shapes, and stops after unsubscribe', () => {
    const board = new BoardModel()
    const seen: string[][] = []
    const unsubscribe = board.subscribe((ids) => seen.push([...ids]))

    const id = board.createShape(rect)
    expect(seen).toEqual([[id]])

    unsubscribe()
    board.createShape(rect)
    expect(seen).toHaveLength(1)
  })

  it('undoes and redoes one Commit at a time', () => {
    const board = new BoardModel()
    board.createShape(rect)
    const second = board.createShape({ ...rect, x: 300 })
    expect(board.getShapes()).toHaveLength(2)

    board.undo()
    expect(board.getShapes()).toHaveLength(1)
    expect(board.canRedo()).toBe(true)

    board.redo()
    expect(board.getShape(second)).toBeDefined()
  })

  it('undo never removes Shapes created by another copy', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    const aliceShape = alice.createShape(rect)
    exchange(alice, bob)
    const bobShape = bob.createShape({ ...rect, x: 300 })
    exchange(alice, bob)

    bob.undo()

    expect(bob.getShape(bobShape)).toBeUndefined()
    expect(bob.getShape(aliceShape)).toBeDefined()
    expect(alice.getShape(aliceShape)).toBeDefined()
  })

  it('skips malformed entries instead of failing', () => {
    const board = new BoardModel()
    const good = board.createShape(rect)
    const broken = new Y.Map<unknown>()
    board.doc.transact(() => {
      board.doc.getMap<unknown>('shapes').set('broken', broken)
      broken.set('kind', 'rectangle')
      broken.set('x', 'not a number')
    })
    board.doc.getMap<unknown>('shapes').set('stray', 42)

    expect(board.getShapes().map((shape) => shape.id)).toEqual([good])
    expect(board.getShape('broken')).toBeUndefined()
    expect(board.getShape('stray')).toBeUndefined()
  })

  it('reports remote changes to subscribers', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    const seen: string[][] = []
    bob.subscribe((ids) => seen.push([...ids]))

    const id = alice.createShape(rect)
    exchange(alice, bob)

    expect(seen.flat()).toContain(id)
    expect(bob.getShape(id)).toBeDefined()
  })

  it('gives identical state and fingerprint once copies have exchanged everything', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    alice.createShape(rect)
    bob.createShape({ ...rect, x: 300 })
    exchange(alice, bob)

    expect(alice.getShapes()).toEqual(bob.getShapes())
    expect(alice.fingerprint()).toBe(bob.fingerprint())
    expect(alice.encodeState()).toEqual(bob.encodeState())
  })
})
