import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { BoardModel } from './BoardModel'
import { geoContainsPoint, geoExit, geoPathData, geoPolygon, isPathGeoKind } from './geoShapes'
import { GEO_KINDS } from './types'

const box = { x: 0, y: 0, width: 100, height: 100 }
const PATH_KINDS = ['diamond', 'triangle', 'hexagon', 'star', 'cloud', 'heart'] as const

describe('geo shapes', () => {
  it('knows which kinds are drawn from a path', () => {
    for (const kind of PATH_KINDS) expect(isPathGeoKind(kind)).toBe(true)
    expect(isPathGeoKind('rectangle')).toBe(false)
    expect(isPathGeoKind('toString')).toBe(false)
  })

  it.each(PATH_KINDS)('the %s outline fills its box exactly', (kind) => {
    const points = geoPolygon(kind, { x: 10, y: 20, width: 200, height: 80 })
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    expect(Math.min(...xs)).toBeCloseTo(10, 3)
    expect(Math.max(...xs)).toBeCloseTo(210, 3)
    expect(Math.min(...ys)).toBeCloseTo(20, 3)
    expect(Math.max(...ys)).toBeCloseTo(100, 3)
  })

  it.each(PATH_KINDS)('the %s contains its centre area but not a far corner', (kind) => {
    expect(geoContainsPoint(kind, box, { x: 50, y: 55 })).toBe(true)
    expect(geoContainsPoint(kind, box, { x: 2, y: 2 })).toBe(false)
    expect(geoContainsPoint(kind, box, { x: 300, y: 300 }, 4)).toBe(false)
  })

  it('a diamond leaves its corners empty, but the edge is hit within tolerance', () => {
    expect(geoContainsPoint('diamond', box, { x: 10, y: 10 })).toBe(false)
    expect(geoContainsPoint('diamond', box, { x: 27, y: 27 }, 3)).toBe(true)
  })

  it('a star leaves the gap between two points empty', () => {
    // Between the top point and the upper-right point, well outside the inner pentagon.
    expect(geoContainsPoint('star', box, { x: 75, y: 15 })).toBe(false)
  })

  it('an arrow from the centre of a diamond leaves through its edge', () => {
    const t = geoExit('diamond', box, { x: 50, y: 50 }, { x: 250, y: 250 })
    // The edge is at (75, 75), a quarter of the way along.
    expect(t).toBeCloseTo(0.125, 2)
  })

  it('an arrow starting outside the figure does not move', () => {
    expect(geoExit('triangle', box, { x: -50, y: -50 }, { x: 50, y: 50 })).toBe(0)
  })

  it('exports SVG path data that starts with a move and closes', () => {
    const data = geoPathData('hexagon', box)
    expect(data.startsWith('M')).toBe(true)
    expect(data.trim().endsWith('Z')).toBe(true)
  })
})

describe('BoardModel and the shape suite', () => {
  it.each(GEO_KINDS)('creates, syncs and reads back a %s', (kind) => {
    const a = new BoardModel()
    const b = new BoardModel()
    const id = a.createShape({ kind, ...box, fillColor: '#ffd8a8' })
    Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc))
    expect(b.getShape(id)).toMatchObject({ kind, ...box, fillColor: '#ffd8a8' })
  })

  it('hit testing finds a star at its centre', () => {
    const board = new BoardModel()
    const id = board.createShape({ kind: 'star', ...box })
    expect(board.shapesAtPoint({ x: 50, y: 55 }).map((s) => s.id)).toEqual([id])
    expect(board.shapesAtPoint({ x: 4, y: 4 })).toEqual([])
  })

  it('arrows have one head unless told otherwise, and the choice is a Commit', () => {
    const board = new BoardModel()
    const arrow = board.createArrow({ start: { type: 'free', x: 0, y: 0 }, end: { type: 'free', x: 100, y: 0 } })
    const line = board.createArrow({
      start: { type: 'free', x: 0, y: 50 },
      end: { type: 'free', x: 100, y: 50 },
      arrowheads: 'none',
    })
    expect(board.getShape(arrow)).toMatchObject({ arrowheads: 'end' })
    expect(board.getShape(line)).toMatchObject({ arrowheads: 'none' })

    board.updateShapes([arrow], { arrowheads: 'both' })
    expect(board.getShape(arrow)).toMatchObject({ arrowheads: 'both' })
    board.undo()
    expect(board.getShape(arrow)).toMatchObject({ arrowheads: 'end' })
  })

  it('arrowheads apply only to arrows', () => {
    const board = new BoardModel()
    const rect = board.createShape({ kind: 'rectangle', ...box })
    board.updateShapes([rect], { arrowheads: 'both' })
    expect(board.getShape(rect)).not.toHaveProperty('arrowheads')
  })
})
