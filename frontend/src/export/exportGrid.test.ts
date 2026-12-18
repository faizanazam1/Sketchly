import { describe, expect, it, vi } from 'vitest'
import { BoardModel } from '../board/BoardModel'
import { paintGrid } from '../canvas/grid'
import { exportArea } from './bounds'
import { paintExport } from './png'
import { boardToSvg } from './svg'

vi.mock('../canvas/grid', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../canvas/grid')>()
  return { ...actual, paintGrid: vi.fn(actual.paintGrid) }
})

const GRID_COLOUR = '#d3cec5'
const ACCENT = '#0e7490'

function sampleShapes() {
  const board = new BoardModel()
  board.createShape({ kind: 'rectangle', x: 0, y: 0, width: 100, height: 60, strokeColor: '#111111', fillColor: 'transparent', strokeWidth: 2 })
  board.createShape({ kind: 'ellipse', x: 150, y: 0, width: 80, height: 80, strokeColor: '#222222', fillColor: 'transparent', strokeWidth: 1 })
  return board.getShapes()
}

/** A 2D context that records what is painted, enough for the export painting code. */
function recordingContext() {
  const fills: string[] = []
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    setTransform: vi.fn(),
    fillRect: vi.fn(() => fills.push(String(ctx.fillStyle))),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arcTo: vi.fn(),
    closePath: vi.fn(),
    rect: vi.fn(),
    ellipse: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(() => fills.push(String(ctx.fillStyle))),
    stroke: vi.fn(),
    strokeRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clip: vi.fn(),
    clearRect: vi.fn(),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    measureText: () => ({ width: 0 }),
    translate: vi.fn(),
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, raw: ctx, fills }
}

describe('exports contain no grid or selection UI', () => {
  it('the PNG painting path never calls the grid', () => {
    const shapes = sampleShapes()
    const { ctx, fills } = recordingContext()
    paintExport(ctx, shapes, exportArea(shapes), { background: true, scale: 2, width: 400, height: 300 })
    expect(paintGrid).not.toHaveBeenCalled()
    expect(fills).not.toContain(GRID_COLOUR)
    expect(fills).not.toContain(ACCENT)
  })

  it('the SVG has only the Shapes, with no grid dots or accent colour', () => {
    const shapes = sampleShapes()
    for (const background of [true, false]) {
      const svg = boardToSvg(shapes, { background })
      expect(svg).not.toContain(GRID_COLOUR)
      expect(svg).not.toContain(ACCENT)
      // One element per Shape, plus the background when it is on.
      const elements = svg.match(/<(rect|ellipse|path|line|text|g|circle|polygon)\b/g) ?? []
      expect(elements.length).toBe(shapes.length + (background ? 1 : 0))
    }
  })
})
