import * as Y from 'yjs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BoardModel } from './BoardModel'

/** Exchange full state both ways, as a sync provider would. */
function sync(a: BoardModel, b: BoardModel): void {
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
}

function arrowOf(board: BoardModel, id: string) {
  const shape = board.getShape(id)
  if (shape?.kind !== 'arrow') throw new Error(`${id} is not an arrow`)
  return shape
}

/** A mocked randomUUID return value: the tests use readable names for IDs. */
const uuid = (name: string) => name as ReturnType<Crypto['randomUUID']>

const box100 = { kind: 'rectangle' as const, x: 0, y: 0, width: 100, height: 100 }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('arrow ends', () => {
  it('a delete and an attach made at the same moment leave the end at its last position, unattached, on both copies', () => {
    const a = new BoardModel()
    const b = new BoardModel()
    const rect = a.createShape(box100)
    sync(a, b)

    const arrow = a.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 300, y: 50 },
    })
    b.deleteShapes([rect])
    sync(a, b)

    for (const copy of [a, b]) {
      expect(copy.getShape(rect)).toBeUndefined()
      expect(arrowOf(copy, arrow).start).toEqual({ x: 100, y: 50, attached: false })
    }
    expect(b.getShapes()).toEqual(a.getShapes())
  })

  it('a deleted Shape is not resurrected by an arrow attached to it', () => {
    const a = new BoardModel()
    const b = new BoardModel()
    const rect = a.createShape(box100)
    sync(a, b)
    a.deleteShapes([rect])
    b.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 300, y: 50 },
    })
    sync(a, b)
    expect(a.getShape(rect)).toBeUndefined()
    expect(b.getShape(rect)).toBeUndefined()
  })

  it('an arrow follows its target when another Participant moves it', () => {
    const a = new BoardModel()
    const b = new BoardModel()
    const rect = a.createShape(box100)
    sync(a, b)
    const arrow = a.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 300, y: 50 },
    })
    sync(a, b)

    b.transformShapes([{ id: rect, x: 0, y: 200, width: 100, height: 100 }])
    sync(a, b)

    // Attach (50, 250) toward (300, 50): the segment leaves the box [0,100]x[200,300] at (100, 210).
    for (const copy of [a, b]) {
      expect(arrowOf(copy, arrow).start).toEqual({ x: 100, y: 210, attached: true, shapeId: rect })
    }
  })

  it('refreshes the stored last position of a bound end when its target moves', () => {
    const a = new BoardModel()
    const b = new BoardModel()
    const rect = a.createShape(box100)
    sync(a, b)
    const arrow = a.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 300, y: 50 },
    })
    sync(a, b)
    b.transformShapes([{ id: rect, x: 0, y: 200, width: 100, height: 100 }])
    sync(a, b)
    // The target is then deleted by the other Participant: the arrow stays where it was last seen.
    a.deleteShapes([rect])
    sync(a, b)
    for (const copy of [a, b]) {
      expect(arrowOf(copy, arrow).start).toEqual({ x: 100, y: 210, attached: false })
    }
  })

  it('delete wins over a concurrent move of the same Shape', () => {
    const a = new BoardModel()
    const b = new BoardModel()
    const rect = a.createShape(box100)
    sync(a, b)
    a.deleteShapes([rect])
    b.transformShapes([{ id: rect, x: 50, y: 50, width: 100, height: 100 }])
    sync(a, b)
    expect(a.getShape(rect)).toBeUndefined()
    expect(b.getShape(rect)).toBeUndefined()
  })

  it('clips both ends of a rectangle-to-rectangle arrow to the outlines, exactly', () => {
    const board = new BoardModel()
    const left = board.createShape(box100)
    const right = board.createShape({ ...box100, x: 200 })
    const arrow = board.createArrow({
      start: { type: 'bound', shapeId: left, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'bound', shapeId: right, ax: 0.5, ay: 0.5, x: 0, y: 0 },
    })
    expect(arrowOf(board, arrow).start).toEqual({ x: 100, y: 50, attached: true, shapeId: left })
    expect(arrowOf(board, arrow).end).toEqual({ x: 200, y: 50, attached: true, shapeId: right })
  })

  it('clips an end to an ellipse outline, exactly', () => {
    const board = new BoardModel()
    const ellipse = board.createShape({ kind: 'ellipse', x: 0, y: 0, width: 100, height: 100 })
    // Centre (50, 50), radius 50. The ray toward (110, 130) has direction (0.6, 0.8): it meets the circle at (80, 90).
    const arrow = board.createArrow({
      start: { type: 'bound', shapeId: ellipse, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 110, y: 130 },
    })
    expect(arrowOf(board, arrow).start).toEqual({ x: 80, y: 90, attached: true, shapeId: ellipse })
  })

  it('dragging an end off its Shape detaches it', () => {
    const board = new BoardModel()
    const rect = board.createShape(box100)
    const arrow = board.createArrow({
      start: { type: 'free', x: 300, y: 50 },
      end: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
    })
    expect(arrowOf(board, arrow).end.attached).toBe(true)

    board.setArrowEnd(arrow, 'end', { type: 'free', x: 300, y: 300 })
    expect(arrowOf(board, arrow).end).toEqual({ x: 300, y: 300, attached: false })
    expect(board.getShape(rect)).toBeDefined()
  })

  it('an end attached to a Shape that is not there yet is reported unattached until a Commit makes it free', () => {
    const randomUUID = vi.spyOn(crypto, 'randomUUID')
    const a = new BoardModel()
    const b = new BoardModel()

    // Arrow first, bound to an ID that does not exist on either copy yet.
    randomUUID.mockReturnValueOnce(uuid('arrow-1'))
    a.createArrow({
      start: { type: 'bound', shapeId: 'late', ax: 0, ay: 0, x: 10, y: 10 },
      end: { type: 'free', x: 50, y: 10 },
    })
    sync(a, b)

    // The Shape arrives afterwards: while the end is still a binding it attaches.
    randomUUID.mockReturnValueOnce(uuid('late'))
    b.createShape(box100)
    sync(a, b)
    expect(arrowOf(a, 'arrow-1').start).toMatchObject({ attached: true, shapeId: 'late' })
  })

  it('the next Commit to the arrow turns a dangling binding into a free point at its last position', () => {
    const randomUUID = vi.spyOn(crypto, 'randomUUID')
    const a = new BoardModel()
    const b = new BoardModel()

    randomUUID.mockReturnValueOnce(uuid('arrow-1'))
    a.createArrow({
      start: { type: 'bound', shapeId: 'late', ax: 0, ay: 0, x: 10, y: 10 },
      end: { type: 'free', x: 50, y: 10 },
    })
    expect(arrowOf(a, 'arrow-1').start).toEqual({ x: 10, y: 10, attached: false })
    a.updateShapes(['arrow-1'], { strokeWidth: 4 })
    sync(a, b)

    randomUUID.mockReturnValueOnce(uuid('late'))
    b.createShape(box100)
    sync(a, b)
    for (const copy of [a, b]) {
      expect(arrowOf(copy, 'arrow-1').start).toEqual({ x: 10, y: 10, attached: false })
    }
  })

  it('setting the other end also settles a dangling end', () => {
    const randomUUID = vi.spyOn(crypto, 'randomUUID')
    const board = new BoardModel()
    randomUUID.mockReturnValueOnce(uuid('arrow-1'))
    board.createArrow({
      start: { type: 'bound', shapeId: 'late', ax: 0, ay: 0, x: 10, y: 10 },
      end: { type: 'free', x: 50, y: 10 },
    })
    board.setArrowEnd('arrow-1', 'end', { type: 'free', x: 60, y: 60 })

    randomUUID.mockReturnValueOnce(uuid('late'))
    const other = new BoardModel()
    other.createShape(box100)
    sync(board, other)
    expect(arrowOf(board, 'arrow-1').start).toEqual({ x: 10, y: 10, attached: false })
  })

  it('moving an arrow detaches its bound ends, which move with it', () => {
    const board = new BoardModel()
    const rect = board.createShape(box100)
    const arrow = board.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 300, y: 50 },
    })
    const before = arrowOf(board, arrow)
    board.transformShapes([{ id: arrow, x: before.x + 10, y: before.y, width: before.width, height: before.height }])

    expect(arrowOf(board, arrow).start).toEqual({ x: 110, y: 50, attached: false })
    expect(arrowOf(board, arrow).end).toEqual({ x: 310, y: 50, attached: false })
  })

  it('moving an arrow together with its target keeps the end bound', () => {
    const board = new BoardModel()
    const rect = board.createShape(box100)
    const arrow = board.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 300, y: 50 },
    })
    const before = arrowOf(board, arrow)
    board.transformShapes([
      { id: rect, x: 100, y: 0, width: 100, height: 100 },
      { id: arrow, x: before.x + 100, y: before.y, width: before.width, height: before.height },
    ])
    expect(arrowOf(board, arrow).start).toEqual({ x: 200, y: 50, attached: true, shapeId: rect })
  })

  it('reports a bound arrow as changed when its target changes, even if the arrow itself was not written', () => {
    const board = new BoardModel()
    const rect = board.createShape(box100)
    const unrelated = board.createShape({ ...box100, x: 500 })
    const arrow = board.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'free', x: 300, y: 50 },
    })
    const seen: string[][] = []
    board.subscribe((ids) => seen.push([...ids]))

    board.deleteShapes([rect])

    expect(seen).toHaveLength(1)
    expect(seen[0]).toEqual(expect.arrayContaining([rect, arrow]))
    expect(seen[0]).not.toContain(unrelated)
  })

  it('clips an end to the box of a text or sticky Shape', () => {
    const board = new BoardModel()
    const text = board.createShape({ kind: 'text', x: 0, y: 0, width: 100, height: 100 })
    const sticky = board.createShape({ kind: 'sticky', x: 200, y: 0, width: 100, height: 100 })
    const arrow = board.createArrow({
      start: { type: 'bound', shapeId: text, ax: 0.5, ay: 0.5, x: 0, y: 0 },
      end: { type: 'bound', shapeId: sticky, ax: 0.5, ay: 0.5, x: 0, y: 0 },
    })
    expect(arrowOf(board, arrow).start).toEqual({ x: 100, y: 50, attached: true, shapeId: text })
    expect(arrowOf(board, arrow).end).toEqual({ x: 200, y: 50, attached: true, shapeId: sticky })
  })
})
