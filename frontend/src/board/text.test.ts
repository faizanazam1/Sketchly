import * as Y from 'yjs'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BoardModel, DEFAULT_FONT_SIZE, DEFAULT_STICKY_COLOR } from './BoardModel'

/** Exchange full state both ways, as a sync provider would. */
function exchange(a: BoardModel, b: BoardModel): void {
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc))
}

const box = { x: 10, y: 20, width: 200, height: 200 }
const sticky = { kind: 'sticky' as const, ...box }
const text = { kind: 'text' as const, ...box, width: 240, height: 40 }

function textOf(model: BoardModel, id: string): string {
  const shape = model.getShape(id)
  if (!shape || (shape.kind !== 'text' && shape.kind !== 'sticky')) throw new Error('not a text Shape')
  return shape.text
}

/** Type a string one keystroke at a time, the way a Participant does. */
function type(model: BoardModel, id: string, index: number, typed: string): void {
  [...typed].forEach((character, i) => model.insertText(id, index + i, character))
}

function countChars(value: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const character of value) counts.set(character, (counts.get(character) ?? 0) + 1)
  return counts
}

describe('text and sticky notes', () => {
  it('creates an empty sticky note and text Shape with default font size and colour', () => {
    const board = new BoardModel()
    const stickyId = board.createShape(sticky)
    const textId = board.createShape(text)

    expect(board.getShape(stickyId)).toMatchObject({
      kind: 'sticky',
      text: '',
      fontSize: DEFAULT_FONT_SIZE,
      stickyColor: DEFAULT_STICKY_COLOR,
    })
    expect(board.getShape(textId)).toMatchObject({ kind: 'text', text: '', fontSize: DEFAULT_FONT_SIZE })
  })

  it('applies one keystroke per insertText and one deletion per deleteText, each as one undo step', () => {
    const board = new BoardModel()
    const id = board.createShape(sticky)
    type(board, id, 0, 'hi')
    board.deleteText(id, 1, 1)
    expect(textOf(board, id)).toBe('h')

    board.undo()
    expect(textOf(board, id)).toBe('hi')
    board.undo()
    expect(textOf(board, id)).toBe('h')
    board.undo()
    expect(textOf(board, id)).toBe('')
  })

  it('replaces a selection in one Commit, so it is one undo step', () => {
    const board = new BoardModel()
    const id = board.createShape(sticky)
    type(board, id, 0, 'hello')
    board.replaceText(id, 1, 3, 'EY')
    expect(textOf(board, id)).toBe('hEYo')

    board.undo()
    expect(textOf(board, id)).toBe('hello')
    expect(board.canUndo()).toBe(true)
  })

  it('drops a replacement to a deleted Shape', () => {
    const board = new BoardModel()
    const id = board.createShape(sticky)
    board.deleteShapes([id])
    const fingerprint = board.fingerprint()
    board.replaceText(id, 0, 1, 'x')
    expect(board.fingerprint()).toBe(fingerprint)
  })

  it('clamps indices into the text', () => {
    const board = new BoardModel()
    const id = board.createShape(text)
    board.insertText(id, 99, 'abc')
    board.insertText(id, -5, 'x')
    board.deleteText(id, 2, 99)
    expect(textOf(board, id)).toBe('xa')
  })

  it('two Participants typing at the same index both keep every character, and their copies agree', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    const id = alice.createShape(sticky)
    exchange(alice, bob)

    alice.insertText(id, 0, 'abc')
    bob.insertText(id, 0, 'xyz')
    exchange(alice, bob)

    expect(textOf(alice, id)).toBe(textOf(bob, id))
    expect(textOf(alice, id)).toHaveLength(6)
    expect(countChars(textOf(alice, id))).toEqual(countChars('abcxyz'))
  })

  it('two Participants typing at different indices of the same note both keep their characters', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    const id = alice.createShape(sticky)
    alice.insertText(id, 0, 'base')
    exchange(alice, bob)

    alice.insertText(id, 0, 'A')
    bob.insertText(id, 4, 'B')
    exchange(alice, bob)

    expect(textOf(alice, id)).toBe(textOf(bob, id))
    expect(countChars(textOf(alice, id))).toEqual(countChars('Abase' + 'B'))
  })

  it('concurrent typing from random positions keeps every character on both copies', () => {
    const typingArbitrary = fc.array(
      fc.record({ at: fc.nat({ max: 20 }), typed: fc.stringMatching(/^[a-z ]{1,6}$/) }),
      { minLength: 1, maxLength: 6 },
    )
    fc.assert(
      fc.property(typingArbitrary, typingArbitrary, (aliceTyping, bobTyping) => {
        const alice = new BoardModel()
        const bob = new BoardModel()
        const id = alice.createShape(sticky)
        exchange(alice, bob)

        for (const { at, typed } of aliceTyping) type(alice, id, at, typed)
        for (const { at, typed } of bobTyping) type(bob, id, at, typed)
        exchange(alice, bob)

        expect(textOf(bob, id)).toBe(textOf(alice, id))
        const expected = new Map<string, number>()
        for (const { typed } of [...aliceTyping, ...bobTyping]) {
          for (const [character, count] of countChars(typed)) {
            expected.set(character, (expected.get(character) ?? 0) + count)
          }
        }
        expect(countChars(textOf(alice, id))).toEqual(expected)
      }),
    )
  })

  it('undo removes only the undoing Participant keystrokes', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    const id = alice.createShape(sticky)
    exchange(alice, bob)
    type(alice, id, 0, 'ab')
    exchange(alice, bob)
    bob.insertText(id, 0, 'X')
    exchange(alice, bob)
    expect(textOf(alice, id)).toBe('Xab')

    alice.undo()
    expect(textOf(alice, id)).toBe('Xa')
    alice.undo()
    exchange(alice, bob)
    expect(textOf(alice, id)).toBe('X')
    expect(textOf(bob, id)).toBe('X')
  })

  it('drops text edits to a deleted Shape, even when they were made concurrently', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    const id = alice.createShape(sticky)
    exchange(alice, bob)

    alice.deleteShapes([id])
    bob.insertText(id, 0, 'lost')
    exchange(alice, bob)

    expect(alice.getShape(id)).toBeUndefined()
    expect(bob.getShape(id)).toBeUndefined()
  })

  it('ignores text edits to a Shape that is already gone, creating no Commit', () => {
    const board = new BoardModel()
    const id = board.createShape(sticky)
    board.deleteShapes([id])
    const fingerprint = board.fingerprint()
    const canUndo = board.canUndo()

    board.insertText(id, 0, 'x')
    board.deleteText(id, 0, 1)

    expect(board.fingerprint()).toBe(fingerprint)
    expect(board.canUndo()).toBe(canUndo)
  })

  it('ignores text edits to Shapes without text', () => {
    const board = new BoardModel()
    const id = board.createShape({ kind: 'rectangle', ...box })
    board.insertText(id, 0, 'x')
    expect(board.getShape(id)).toMatchObject({ kind: 'rectangle' })
    expect(board.getShape(id)).not.toHaveProperty('text')
  })

  it('undoing a delete restores the text the Shape had', () => {
    const board = new BoardModel()
    const id = board.createShape(sticky)
    type(board, id, 0, 'keep')
    board.deleteShapes([id])
    expect(board.getShape(id)).toBeUndefined()

    board.undo()
    expect(textOf(board, id)).toBe('keep')
  })

  it('updates font size on text and sticky notes, and sticky colour only on sticky notes', () => {
    const board = new BoardModel()
    const stickyId = board.createShape(sticky)
    const textId = board.createShape(text)
    const rectangleId = board.createShape({ kind: 'rectangle', ...box })

    board.updateShapes([stickyId, textId, rectangleId], { fontSize: 40, stickyColor: '#a5d8ff' })

    expect(board.getShape(stickyId)).toMatchObject({ fontSize: 40, stickyColor: '#a5d8ff' })
    expect(board.getShape(textId)).toMatchObject({ fontSize: 40 })
    expect(board.getShape(textId)).not.toHaveProperty('stickyColor')
    expect(board.getShape(rectangleId)).not.toHaveProperty('fontSize')
  })

  it('syncs font size and sticky colour to other copies', () => {
    const alice = new BoardModel()
    const bob = new BoardModel()
    const id = alice.createShape(sticky)
    exchange(alice, bob)

    alice.updateShapes([id], { fontSize: 28, stickyColor: '#b2f2bb' })
    exchange(alice, bob)

    expect(bob.getShape(id)).toMatchObject({ fontSize: 28, stickyColor: '#b2f2bb' })
  })

  it('skips malformed text and sticky entries', () => {
    const board = new BoardModel()
    const shapes = board.doc.getMap<unknown>('shapes')
    const good = board.createShape(sticky)
    board.doc.transact(() => {
      // Text stored as a plain string instead of shared text.
      const stringText = new Y.Map<unknown>()
      shapes.set('string-text', stringText)
      Object.entries({ kind: 'text', x: 0, y: 0, width: 10, height: 10, strokeColor: '#000', fillColor: 'transparent', strokeWidth: 2, order: 'a0', fontSize: 20, text: 'plain' }).forEach(([key, value]) => stringText.set(key, value))
      // Sticky without a colour.
      const noColour = new Y.Map<unknown>()
      shapes.set('no-colour', noColour)
      Object.entries({ kind: 'sticky', x: 0, y: 0, width: 10, height: 10, strokeColor: '#000', fillColor: 'transparent', strokeWidth: 2, order: 'a1', fontSize: 20, text: new Y.Text() }).forEach(([key, value]) => noColour.set(key, value))
      // Text without a font size.
      const noSize = new Y.Map<unknown>()
      shapes.set('no-size', noSize)
      Object.entries({ kind: 'text', x: 0, y: 0, width: 10, height: 10, strokeColor: '#000', fillColor: 'transparent', strokeWidth: 2, order: 'a2', text: new Y.Text() }).forEach(([key, value]) => noSize.set(key, value))
    })

    expect(board.getShapes().map((shape) => shape.id)).toEqual([good])
    expect(board.getShape('string-text')).toBeUndefined()
    expect(board.getShape('no-colour')).toBeUndefined()
    expect(board.getShape('no-size')).toBeUndefined()
  })
})
