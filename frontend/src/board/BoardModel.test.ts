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

/**
 * Same Shapes and same state vector. Byte-equal encodings are not required: two copies can hold
 * the same logical state with different update encodings, so fingerprints over bytes may differ.
 */
function expectSameVisibleState(a: BoardModel, b: BoardModel): void {
  expect(a.getShapes()).toEqual(b.getShapes())
  expect(Y.encodeStateVector(a.doc)).toEqual(Y.encodeStateVector(b.doc))
}

describe('BoardModel edits to existing Shapes', () => {
  function pair() {
    const alice = new BoardModel()
    const bob = new BoardModel()
    return { alice, bob }
  }

  it('moves and resizes Shapes with transformShapes', () => {
    const board = new BoardModel()
    const id = board.createShape(rect)
    board.transformShapes([{ id, x: 1, y: 2, width: 3, height: 4 }])
    expect(board.getShape(id)).toMatchObject({ x: 1, y: 2, width: 3, height: 4 })
  })

  it('applies style updates with updateShapes', () => {
    const board = new BoardModel()
    const id = board.createShape(rect)
    board.updateShapes([id], { strokeColor: '#ff0000', fillColor: '#00ff00' })
    expect(board.getShape(id)).toMatchObject({ strokeColor: '#ff0000', fillColor: '#00ff00' })
  })

  it('deletes Shapes with deleteShapes', () => {
    const board = new BoardModel()
    const a = board.createShape(rect)
    const b = board.createShape({ ...rect, x: 300 })
    board.deleteShapes([a])
    expect(board.getShapes().map((shape) => shape.id)).toEqual([b])
  })

  it('ignores transforms, updates and deletes for Shapes that are not present', () => {
    const board = new BoardModel()
    const id = board.createShape(rect)
    board.deleteShapes([id])
    expect(() => board.transformShapes([{ id, x: 5, y: 5, width: 5, height: 5 }])).not.toThrow()
    expect(() => board.updateShapes([id], { strokeColor: '#000000' })).not.toThrow()
    expect(() => board.deleteShapes([id, 'missing'])).not.toThrow()
    expect(board.getShape(id)).toBeUndefined()
    expect(board.getShapes()).toEqual([])
  })

  it('keeps concurrent recolour and move of the same Shape', () => {
    const { alice, bob } = pair()
    const id = alice.createShape(rect)
    exchange(alice, bob)

    alice.updateShapes([id], { strokeColor: '#ff0000' })
    bob.transformShapes([{ id, x: 400, y: 400, width: 100, height: 50 }])
    exchange(alice, bob)

    for (const board of [alice, bob]) {
      expect(board.getShape(id)).toMatchObject({
        strokeColor: '#ff0000',
        x: 400,
        y: 400,
      })
    }
    expectSameVisibleState(alice, bob)
  })

  it('drops a move released after a concurrent delete, and the Shape stays deleted on both copies', () => {
    const { alice, bob } = pair()
    const id = alice.createShape(rect)
    exchange(alice, bob)

    bob.deleteShapes([id])
    alice.transformShapes([{ id, x: 400, y: 400, width: 100, height: 50 }])
    exchange(alice, bob)

    expect(alice.getShape(id)).toBeUndefined()
    expect(bob.getShape(id)).toBeUndefined()
    expect(alice.getShapes()).toEqual([])
    expectSameVisibleState(alice, bob)
  })

  it('moving several Shapes is one Commit: one undo step restores all of them', () => {
    const board = new BoardModel()
    const a = board.createShape(rect)
    const b = board.createShape({ ...rect, x: 300 })
    const before = board.getShapes()

    board.transformShapes([
      { id: a, x: 50, y: 50, width: 100, height: 50 },
      { id: b, x: 350, y: 50, width: 100, height: 50 },
    ])
    expect(board.getShape(a)?.x).toBe(50)

    board.undo()
    expect(board.getShapes()).toEqual(before)
    expect(board.canUndo()).toBe(true)
  })

  it('undo reverts only this copy\'s own Commits and leaves the other copy\'s edits alone', () => {
    const { alice, bob } = pair()
    const id = alice.createShape(rect)
    exchange(alice, bob)

    bob.updateShapes([id], { fillColor: '#00ff00' })
    alice.transformShapes([{ id, x: 200, y: 200, width: 100, height: 50 }])
    exchange(alice, bob)

    alice.undo()
    exchange(alice, bob)

    for (const board of [alice, bob]) {
      expect(board.getShape(id)).toMatchObject({ x: 10, y: 20, fillColor: '#00ff00' })
    }
    expectSameVisibleState(alice, bob)
  })

  it('undo of a move does not bring back a Shape another copy deleted', () => {
    const { alice, bob } = pair()
    const id = alice.createShape(rect)
    exchange(alice, bob)

    alice.transformShapes([{ id, x: 200, y: 200, width: 100, height: 50 }])
    exchange(alice, bob)
    bob.deleteShapes([id])
    exchange(alice, bob)

    alice.undo()
    exchange(alice, bob)

    expect(alice.getShape(id)).toBeUndefined()
    expect(bob.getShape(id)).toBeUndefined()
    expectSameVisibleState(alice, bob)
  })

  it('undo of a move whose Shape was deleted concurrently does not re-create it', () => {
    const { alice, bob } = pair()
    const id = alice.createShape(rect)
    exchange(alice, bob)

    alice.transformShapes([{ id, x: 200, y: 200, width: 100, height: 50 }])
    bob.deleteShapes([id])
    exchange(alice, bob)

    alice.undo()
    exchange(alice, bob)

    expect(alice.getShape(id)).toBeUndefined()
    expect(bob.getShape(id)).toBeUndefined()
  })

  it('undo of this copy\'s own delete brings the Shape back', () => {
    const board = new BoardModel()
    const id = board.createShape(rect)
    board.deleteShapes([id])
    expect(board.getShape(id)).toBeUndefined()

    board.undo()

    expect(board.getShape(id)).toMatchObject({ x: 10, y: 20, width: 100, height: 50 })
  })

  it('undo of this copy\'s own delete does not bring back a Shape deleted by the other copy as well', () => {
    const { alice, bob } = pair()
    const id = alice.createShape(rect)
    exchange(alice, bob)

    alice.deleteShapes([id])
    bob.deleteShapes([id])
    exchange(alice, bob)
    alice.undo()
    exchange(alice, bob)

    expect(alice.getShape(id)).toBeUndefined()
    expect(bob.getShape(id)).toBeUndefined()
  })
})

describe('BoardModel hit testing', () => {
  it('returns the Shapes under a point, topmost first', () => {
    const board = new BoardModel()
    const bottom = board.createShape({ kind: 'rectangle', x: 0, y: 0, width: 200, height: 200 })
    const top = board.createShape({ kind: 'rectangle', x: 100, y: 100, width: 200, height: 200 })

    expect(board.shapesAtPoint({ x: 150, y: 150 }).map((s) => s.id)).toEqual([top, bottom])
    expect(board.shapesAtPoint({ x: 50, y: 50 }).map((s) => s.id)).toEqual([bottom])
    expect(board.shapesAtPoint({ x: 500, y: 500 })).toEqual([])
  })

  it('tolerates a few units outside a Shape edge', () => {
    const board = new BoardModel()
    const id = board.createShape({ kind: 'rectangle', x: 100, y: 100, width: 50, height: 50 })
    expect(board.shapesAtPoint({ x: 98, y: 120 }).map((s) => s.id)).toEqual([id])
    expect(board.shapesAtPoint({ x: 80, y: 120 })).toEqual([])
  })

  it('returns the Shapes whose box overlaps a rectangle, in stacking order', () => {
    const board = new BoardModel()
    const a = board.createShape({ kind: 'rectangle', x: 0, y: 0, width: 50, height: 50 })
    const b = board.createShape({ kind: 'rectangle', x: 40, y: 40, width: 50, height: 50 })
    board.createShape({ kind: 'rectangle', x: 500, y: 500, width: 50, height: 50 })

    expect(board.shapesInRect({ x: 30, y: 30, width: 20, height: 20 }).map((s) => s.id)).toEqual([a, b])
    expect(board.shapesInRect({ x: 0, y: 0, width: 10, height: 10 }).map((s) => s.id)).toEqual([a])
    expect(board.shapesInRect({ x: 200, y: 200, width: 10, height: 10 })).toEqual([])
  })

  it('creates many Shapes in one Commit, in the given stacking order', () => {
    const board = new BoardModel()
    const ids = board.createShapes([rect, { ...rect, x: 500 }, { ...rect, x: 900 }])
    expect(board.getShapes().map((shape) => shape.id)).toEqual(ids)

    board.undo()
    expect(board.getShapes()).toEqual([])
  })

  it('keeps the stacking order current after a remote change', () => {
    const local = new BoardModel()
    const remote = new BoardModel()
    local.createShape(rect)
    exchange(local, remote)
    expect(local.getShapes()).toHaveLength(1)

    const top = remote.createShape({ ...rect, x: 700 })
    exchange(local, remote)
    expect(local.getShapes().map((shape) => shape.id).at(-1)).toBe(top)
  })

  it('applies a hit tolerance when one is given', () => {
    const board = new BoardModel()
    const id = board.createShape({ ...rect, x: 100, width: 50 })
    expect(board.shapesAtPoint({ x: 92, y: 40 })).toEqual([])
    expect(board.shapesAtPoint({ x: 92, y: 40 }, 10).map((shape) => shape.id)).toEqual([id])
  })
})
