import { describe, expect, it } from 'vitest'
import { BoardModel } from '../board/BoardModel'
import { Selection } from './selection'
import { selectTool } from './selectTool'
import type { ToolContext } from './types'

/** A read-only context over a real Board model with one rectangle at (0,0)-(100,100). */
function setup(readOnly: boolean) {
  const board = new BoardModel()
  const id = board.createShape({ kind: 'rectangle', x: 0, y: 0, width: 100, height: 100 })
  const selection = new Selection()
  const context: ToolContext = {
    board,
    selection,
    newShapeStyle: {},
    edit: () => undefined,
    unitsPerPixel: 1,
    readOnly,
  }
  return { board, id, selection, context }
}

const inside = { x: 50, y: 50, pressure: 0.5 }
const outside = { x: 500, y: 500, pressure: 0.5 }

describe('select tool in a read-only Board', () => {
  it('selects a Shape but cannot move it', () => {
    const { board, id, selection, context } = setup(true)
    const gesture = selectTool.start(context, inside, { shift: false })
    expect(selection.list()).toEqual([id])
    gesture?.move({ x: 200, y: 200, pressure: 0.5 })
    gesture?.release({ x: 200, y: 200, pressure: 0.5 })
    expect(board.getShape(id)).toMatchObject({ x: 0, y: 0, width: 100, height: 100 })
  })

  it('does not move an already selected Shape by dragging it', () => {
    const { board, id, selection, context } = setup(true)
    selection.set([id])
    const gesture = selectTool.start(context, inside, { shift: false })
    gesture?.move({ x: 300, y: 300, pressure: 0.5 })
    gesture?.release({ x: 300, y: 300, pressure: 0.5 })
    expect(board.getShape(id)).toMatchObject({ x: 0, y: 0 })
  })

  it('does not start a resize from a selection handle', () => {
    const { board, id, selection, context } = setup(true)
    selection.set([id])
    // The bottom-right corner of the selection is a resize handle when editing is allowed.
    const gesture = selectTool.start(context, { x: 100, y: 100, pressure: 0.5 }, { shift: false })
    gesture?.move({ x: 250, y: 250, pressure: 0.5 })
    gesture?.release({ x: 250, y: 250, pressure: 0.5 })
    expect(board.getShape(id)).toMatchObject({ width: 100, height: 100 })
  })

  it('still runs a selection box on empty space', () => {
    const { selection, context } = setup(true)
    const gesture = selectTool.start(context, outside, { shift: false })
    gesture?.move({ x: 400, y: 400, pressure: 0.5 })
    gesture?.release({ x: 400, y: 400, pressure: 0.5 })
    expect(selection.list()).toEqual([])
  })

  it('moves a Shape when editing is allowed (control case)', () => {
    const { board, id, selection, context } = setup(false)
    selection.set([id])
    const gesture = selectTool.start(context, inside, { shift: false })
    gesture?.move({ x: 80, y: 80, pressure: 0.5 })
    gesture?.release({ x: 80, y: 80, pressure: 0.5 })
    expect(board.getShape(id)).toMatchObject({ x: 30, y: 30 })
  })
})
