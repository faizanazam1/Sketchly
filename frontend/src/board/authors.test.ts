import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { BoardModel } from './BoardModel'
import { browserId, BROWSER_ID_STORAGE_KEY } from '../presence/identity'

const rect = { kind: 'rectangle' as const, x: 0, y: 0, width: 10, height: 10 }

/** Two models on one shared Doc pair, kept in sync both ways. */
function pair(a: string, b: string) {
  const left = new BoardModel(new Y.Doc(), { authorId: a })
  const right = new BoardModel(new Y.Doc(), { authorId: b })
  left.doc.on('update', (update: Uint8Array) => Y.applyUpdate(right.doc, update))
  right.doc.on('update', (update: Uint8Array) => Y.applyUpdate(left.doc, update))
  return { left, right }
}

describe('Shape authors and clearing your own work', () => {
  it('records the author on every kind of Shape it creates, and others see it', () => {
    const { left, right } = pair('browser-a', 'browser-b')
    const box = left.createShape(rect)
    const stroke = left.createShape({ kind: 'freehand', points: [[0, 0, 0.5], [5, 5, 0.5]] })
    const arrow = left.createArrow({ start: { type: 'free', x: 0, y: 0 }, end: { type: 'free', x: 9, y: 9 } })
    for (const id of [box, stroke, arrow]) expect(right.getShape(id)?.createdBy).toBe('browser-a')
  })

  it("lists only its own Shapes, so clearing them leaves everyone else's", () => {
    const { left, right } = pair('browser-a', 'browser-b')
    const mine = [left.createShape(rect), left.createShape({ ...rect, kind: 'star' })]
    const theirs = right.createShape({ ...rect, x: 50 })
    expect(left.ownShapeIds()).toEqual(mine)
    expect(right.ownShapeIds()).toEqual([theirs])

    left.deleteShapes(left.ownShapeIds())
    expect(right.getShapes().map((shape) => shape.id)).toEqual([theirs])
  })

  it('clearing is one Commit, so one undo brings it all back', () => {
    const board = new BoardModel(new Y.Doc(), { authorId: 'browser-a' })
    board.createShape(rect)
    board.createShape({ ...rect, x: 20 })
    board.deleteShapes(board.getShapes().map((shape) => shape.id))
    expect(board.getShapes()).toHaveLength(0)
    board.undo()
    expect(board.getShapes()).toHaveLength(2)
  })

  it('a model with no author records none and owns nothing', () => {
    const board = new BoardModel()
    const id = board.createShape(rect)
    expect(board.getShape(id)).not.toHaveProperty('createdBy')
    expect(board.ownShapeIds()).toEqual([])
  })
})

describe('browserId', () => {
  it('is created once and then kept in storage', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    } as unknown as Storage
    const first = browserId(storage)
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(store.get(BROWSER_ID_STORAGE_KEY)).toBe(first)
    expect(browserId(storage)).toBe(first)
  })
})
