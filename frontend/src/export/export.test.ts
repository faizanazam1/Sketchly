import { describe, expect, it } from 'vitest'
import { BoardModel } from '../board/BoardModel'
import { exportBoard } from './exportBoard'
import { boardToSvg } from './svg'

const RECT_COLOR = '#111111'
const ELLIPSE_COLOR = '#222222'
const STROKE_COLOR = '#333333'
const TEXT_COLOR = '#444444'
const STICKY_FILL = '#b2f2bb'
const ARROW_COLOR = '#666666'

interface Sample {
  readonly board: BoardModel
  readonly rect: string
  readonly ellipse: string
  readonly freehand: string
  readonly text: string
  readonly sticky: string
  readonly arrow: string
}

/** A Board with every Shape kind, a bound arrow, and text with XML-significant characters. */
function sampleBoard(): Sample {
  const board = new BoardModel()
  const rect = board.createShape({
    kind: 'rectangle',
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    strokeColor: RECT_COLOR,
    fillColor: '#ffec99',
    strokeWidth: 2,
  })
  const ellipse = board.createShape({
    kind: 'ellipse',
    x: 200,
    y: 0,
    width: 80,
    height: 80,
    strokeColor: ELLIPSE_COLOR,
    fillColor: 'transparent',
    strokeWidth: 1,
  })
  const freehand = board.createShape({
    kind: 'freehand',
    points: [
      [300, 20, 0.5],
      [320, 40, 0.5],
      [340, 30, 0.5],
      [360, 60, 0.5],
    ],
    strokeColor: STROKE_COLOR,
    strokeWidth: 2,
  })
  const text = board.createShape({ kind: 'text', x: 0, y: 200, width: 200, height: 40, fontSize: 20, strokeColor: TEXT_COLOR })
  board.insertText(text, 0, 'a < b & c > "d"')
  const sticky = board.createShape({
    kind: 'sticky',
    x: 300,
    y: 200,
    width: 120,
    height: 120,
    stickyColor: STICKY_FILL,
    strokeColor: TEXT_COLOR,
    fontSize: 14,
  })
  board.insertText(sticky, 0, 'Hello there, this sticky text wraps')
  const arrow = board.createArrow({
    start: { type: 'bound', shapeId: rect, ax: 1, ay: 0.5, x: 100, y: 25 },
    end: { type: 'free', x: 200, y: 150 },
    strokeColor: ARROW_COLOR,
    strokeWidth: 2,
  })
  return { board, rect, ellipse, freehand, text, sticky, arrow }
}

/** Parse the viewBox into numbers: min x, min y, width, height. */
function viewBoxOf(svg: string): number[] {
  const match = /viewBox="([^"]+)"/.exec(svg)
  if (!match) throw new Error('no viewBox')
  return match[1].split(' ').map(Number)
}

/**
 * A structural well-formedness check: every element opens and closes in order, and text is
 * escaped. Uses DOMParser when the environment has it.
 */
function assertWellFormed(svg: string): void {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    expect(doc.getElementsByTagName('parsererror').length).toBe(0)
    return
  }
  const stack: string[] = []
  const tag = /<(\/?)([A-Za-z][\w:-]*)(?:\s[^<>]*?)?(\/?)>/g
  let match: RegExpExecArray | null
  while ((match = tag.exec(svg)) !== null) {
    const [, closing, name, selfClosing] = match
    if (closing) {
      expect(stack.pop()).toBe(name)
    } else if (!selfClosing) {
      stack.push(name)
    }
  }
  expect(stack).toEqual([])
  // Outside tags, text must not contain a bare `&` or angle bracket.
  const text = svg.replace(/<[^>]*>/g, '')
  expect(text).not.toMatch(/&(?!(amp|lt|gt|quot|apos|#\d+);)/)
  expect(text).not.toMatch(/[<>]/)
}

describe('SVG export', () => {
  it('draws one element per Shape kind and is well-formed', () => {
    const { board } = sampleBoard()
    const svg = boardToSvg(board.getShapes(), { background: false })
    assertWellFormed(svg)
    expect(svg).toContain('<svg ')
    expect(svg.match(/<rect /g)?.length).toBe(2) // rectangle and sticky note background
    expect(svg.match(/<ellipse /g)?.length).toBe(1)
    expect(svg.match(/<path /g)?.length).toBe(1) // freehand stroke
    expect(svg.match(/<line /g)?.length).toBe(1) // arrow shaft
    expect(svg.match(/<polygon /g)?.length).toBe(1) // arrowhead
    expect(svg.match(/<text /g)?.length).toBe(2) // text and sticky text
  })

  it('escapes text content and keeps every line as a tspan', () => {
    const { board } = sampleBoard()
    const svg = boardToSvg(board.getShapes(), { background: false })
    expect(svg).toContain('a &lt; b &amp; c &gt; &quot;d&quot;')
    expect(svg).not.toContain('a < b & c')
    expect(svg).toMatch(/<tspan [^>]*>Hello there,<\/tspan>/)
  })

  it('has a viewBox that covers every exported Shape', () => {
    const { board } = sampleBoard()
    const svg = boardToSvg(board.getShapes(), { background: false })
    const [vx, vy, vw, vh] = viewBoxOf(svg)
    for (const shape of board.getShapes()) {
      expect(shape.x).toBeGreaterThanOrEqual(vx)
      expect(shape.y).toBeGreaterThanOrEqual(vy)
      expect(shape.x + shape.width).toBeLessThanOrEqual(vx + vw)
      expect(shape.y + shape.height).toBeLessThanOrEqual(vy + vh)
    }
  })

  it('adds a white background rectangle only when asked', () => {
    const { board } = sampleBoard()
    const plain = boardToSvg(board.getShapes(), { background: false })
    expect(plain).not.toContain('fill="#ffffff"')
    const filled = boardToSvg(board.getShapes(), { background: true })
    const [vx, vy, vw, vh] = viewBoxOf(filled)
    expect(filled).toContain(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#ffffff"/>`)
  })

  it('draws a transparent fill as none', () => {
    const { board, ellipse } = sampleBoard()
    expect(board.getShape(ellipse)?.kind).toBe('ellipse')
    const svg = boardToSvg(board.getShapes(), { background: false })
    expect(svg).toMatch(new RegExp(`<ellipse [^>]*fill="none" stroke="${ELLIPSE_COLOR}"`))
  })

  it('exports only the selected Shapes when IDs are given, and the whole Board otherwise', async () => {
    const { board, rect } = sampleBoard()
    const selected = await exportBoard(board, { format: 'svg', shapeIds: [rect], background: false, scale: 1 })
    const svg = await selected.text()
    assertWellFormed(svg)
    expect(svg).toContain(RECT_COLOR)
    expect(svg).not.toContain(ELLIPSE_COLOR)
    expect(svg).not.toContain(STROKE_COLOR)
    expect(svg).not.toContain(ARROW_COLOR)
    expect(viewBoxOf(svg)[2]).toBeLessThan(200)

    const whole = await exportBoard(board, { format: 'svg', shapeIds: [], background: false, scale: 1 })
    const wholeSvg = await whole.text()
    expect(wholeSvg).toContain(ELLIPSE_COLOR)
    expect(wholeSvg).toContain(ARROW_COLOR)
  })

  it('rejects an empty Board', async () => {
    const board = new BoardModel()
    await expect(exportBoard(board, { format: 'svg', background: true, scale: 1 })).rejects.toThrow('Nothing to export')
  })

  it('returns an SVG Blob', async () => {
    const { board } = sampleBoard()
    const blob = await exportBoard(board, { format: 'svg', background: true, scale: 1 })
    expect(blob.type).toBe('image/svg+xml')
    expect(blob.size).toBeGreaterThan(0)
  })
})
