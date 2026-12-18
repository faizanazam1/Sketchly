import { describe, expect, it } from 'vitest'
import { BoardModel } from './BoardModel'

const rect = { kind: 'rectangle' as const, x: 0, y: 0, width: 50, height: 50 }

describe('BoardModel styling of existing Shapes', () => {
  it('updates stroke colour, fill colour and stroke width of several Shapes as one Commit', () => {
    const board = new BoardModel()
    const a = board.createShape(rect)
    const b = board.createShape({ ...rect, kind: 'ellipse' })

    board.updateShapes([a, b], { strokeColor: '#e03131', fillColor: '#ffec99', strokeWidth: 4 })
    for (const id of [a, b]) {
      expect(board.getShape(id)).toMatchObject({ strokeColor: '#e03131', fillColor: '#ffec99', strokeWidth: 4 })
    }

    board.undo()
    expect(board.getShape(a)).toMatchObject({ strokeColor: '#1e1e1e', fillColor: 'transparent', strokeWidth: 2 })
    expect(board.getShape(b)).toMatchObject({ strokeColor: '#1e1e1e', fillColor: 'transparent', strokeWidth: 2 })
  })

  it('a transparent fill is stored as the string "transparent"', () => {
    const board = new BoardModel()
    const id = board.createShape({ ...rect, fillColor: '#ffec99' })

    board.updateShapes([id], { fillColor: 'transparent' })
    expect(board.getShape(id)?.fillColor).toBe('transparent')
  })
})
