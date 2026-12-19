import { describe, expect, it } from 'vitest'
import type { ArrowShape, RectangleShape, Shape } from '../board/types'
import type { Overlay } from '../tools/types'
import {
  PREVIEW_POINT_LIMIT,
  PREVIEW_SHAPE_LIMIT,
  PREVIEW_TTL_MS,
  bodyOfGesture,
  isPreviewFresh,
  nextPreviewExpiry,
  parsePreview,
  resolvePreview,
  resolveRemotePreviews,
  type Preview,
} from './preview'

const seq = 7

function strokePreview(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { kind: 'stroke', seq, strokeWidth: 2, points: [[1, 2, 0.5], [3, 4, 0.5]], ...overrides }
}

describe('parsePreview', () => {
  it('accepts each kind of well-formed Preview', () => {
    expect(parsePreview(strokePreview())).toMatchObject({ kind: 'stroke', seq, strokeWidth: 2 })
    expect(
      parsePreview({ kind: 'shapes', seq, shapes: [{ id: 'a', x: 0, y: 0, width: 10, height: 5 }] }),
    ).toMatchObject({ kind: 'shapes', shapes: [{ id: 'a', x: 0, y: 0, width: 10, height: 5 }] })
    expect(parsePreview({ kind: 'outline', seq, shape: 'ellipse', box: { x: 1, y: 1, width: 3, height: 4 } })).toMatchObject({
      kind: 'outline',
      shape: 'ellipse',
    })
    expect(parsePreview({ kind: 'arrow', seq, id: null, start: { x: 0, y: 0 }, end: { x: 5, y: 5 } })).toMatchObject({
      kind: 'arrow',
      id: null,
    })
    expect(parsePreview({ kind: 'arrow', seq, id: 'arrow-1', start: { x: 0, y: 0 }, end: { x: 5, y: 5 } })).toMatchObject({
      id: 'arrow-1',
    })
  })

  it.each([
    ['a non-object', 'stroke'],
    ['an unknown kind', { ...strokePreview(), kind: 'text' }],
    ['a missing sequence number', { ...strokePreview(), seq: undefined }],
    ['a fractional sequence number', { ...strokePreview(), seq: 1.5 }],
    ['a negative sequence number', { ...strokePreview(), seq: -1 }],
    ['a stroke width of zero', strokePreview({ strokeWidth: 0 })],
    ['a stroke width that is too large', strokePreview({ strokeWidth: 1000 })],
    ['an empty stroke', strokePreview({ points: [] })],
    ['a point with two coordinates', strokePreview({ points: [[1, 2]] })],
    ['a point with a NaN coordinate', strokePreview({ points: [[Number.NaN, 2, 0.5]] })],
    ['a stroke over the point cap', strokePreview({ points: Array.from({ length: PREVIEW_POINT_LIMIT + 1 }, () => [0, 0, 0.5]) })],
    ['a shapes preview with no shapes', { kind: 'shapes', seq, shapes: [] }],
    ['a shapes preview over the shape cap', { kind: 'shapes', seq, shapes: Array.from({ length: PREVIEW_SHAPE_LIMIT + 1 }, (_, i) => ({ id: `s${i}`, x: 0, y: 0, width: 1, height: 1 })) }],
    ['a shape with a negative width', { kind: 'shapes', seq, shapes: [{ id: 'a', x: 0, y: 0, width: -1, height: 1 }] }],
    ['a shape with an empty id', { kind: 'shapes', seq, shapes: [{ id: '', x: 0, y: 0, width: 1, height: 1 }] }],
    ['an outline of an unknown kind', { kind: 'outline', seq, shape: 'text', box: { x: 0, y: 0, width: 1, height: 1 } }],
    ['an arrow with a non-point end', { kind: 'arrow', seq, id: null, start: { x: 0, y: 0 }, end: 'here' }],
    ['an arrow with an overlong id', { kind: 'arrow', seq, id: 'x'.repeat(101), start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }],
  ])('rejects %s', (_label, value) => {
    expect(parsePreview(value)).toBeNull()
  })
})

function overlayWith(parts: Partial<Overlay>): Overlay {
  return { geometry: new Map(), outline: null, ...parts }
}

describe('bodyOfGesture', () => {
  it('sends the last points of a stroke, rounded, and nothing older than the cap', () => {
    const points = Array.from({ length: PREVIEW_POINT_LIMIT + 20 }, (_, i) => [i + 0.123456, i, 0.5] as const)
    const body = bodyOfGesture(overlayWith({ stroke: { points, strokeColor: '#000000', strokeWidth: 2 } }))
    expect(body?.kind).toBe('stroke')
    if (body?.kind !== 'stroke') throw new Error('not a stroke')
    expect(body.points).toHaveLength(PREVIEW_POINT_LIMIT)
    expect(body.points[0]).toEqual([20.12, 20, 0.5])
    expect(body.points.at(-1)).toEqual([PREVIEW_POINT_LIMIT + 19.12, PREVIEW_POINT_LIMIT + 19, 0.5])
  })

  it('sends the moved geometry of the Shapes being dragged', () => {
    const geometry = new Map([['a', { x: 10.004, y: 20, width: 30, height: 40 }]])
    expect(bodyOfGesture(overlayWith({ geometry }))).toEqual({
      kind: 'shapes',
      shapes: [{ id: 'a', x: 10, y: 20, width: 30, height: 40 }],
    })
  })

  it('sends the kind and box of a geometric Shape being drawn, and nothing for a marquee', () => {
    const box = { x: 1, y: 2, width: 3, height: 4 }
    const draft = { id: 'draft', kind: 'star' as const, order: '', ...box, strokeColor: '#000000', fillColor: 'transparent', strokeWidth: 2 }
    expect(bodyOfGesture(overlayWith({ draft }))).toEqual({ kind: 'outline', shape: 'star', box })
    expect(bodyOfGesture(overlayWith({ outline: box }))).toBeNull()
  })

  it('sends an arrow draft, or one moved end of an existing arrow', () => {
    const start = { x: 0, y: 0 }
    const end = { x: 9.999, y: 3 }
    expect(bodyOfGesture(overlayWith({ arrowPreview: { id: null, start, end } }))).toEqual({
      kind: 'arrow',
      id: null,
      start,
      end: { x: 10, y: 3 },
    })
    expect(bodyOfGesture(overlayWith({ arrowPreview: { id: 'arrow-1', start, end } }))).toMatchObject({ id: 'arrow-1' })
  })

  it('sends nothing for a marquee or an empty gesture', () => {
    expect(bodyOfGesture(overlayWith({}))).toBeNull()
  })

  it('caps the Shapes of a move', () => {
    const geometry = new Map(Array.from({ length: PREVIEW_SHAPE_LIMIT + 5 }, (_, i) => [`s${i}`, { x: 0, y: 0, width: 1, height: 1 }] as const))
    const body = bodyOfGesture(overlayWith({ geometry }))
    expect(body?.kind === 'shapes' ? body.shapes.length : -1).toBe(PREVIEW_SHAPE_LIMIT)
  })

  it('produces bodies that the receiver accepts', () => {
    const draft = { id: 'draft', kind: 'heart' as const, order: '', x: 0, y: 0, width: 5, height: 5, strokeColor: '#000000', fillColor: 'transparent', strokeWidth: 2 }
    const body = bodyOfGesture(overlayWith({ draft }))
    expect(body).not.toBeNull()
    expect(parsePreview({ ...body, seq: 1 })).not.toBeNull()
  })
})

describe('preview expiry', () => {
  it('is fresh strictly inside the time to live, and stale from it on', () => {
    expect(isPreviewFresh(1000, 1000 + PREVIEW_TTL_MS - 1)).toBe(true)
    expect(isPreviewFresh(1000, 1000 + PREVIEW_TTL_MS)).toBe(false)
  })

  it('reports how long until the first fresh Preview expires', () => {
    expect(nextPreviewExpiry([], 0)).toBeNull()
    // Received at 1000 and 3000: the first expires at 6000, the second at 8000.
    expect(nextPreviewExpiry([1000, 3000], 4000)).toBe(2000)
    // At 6000 the first has expired, so the second is next.
    expect(nextPreviewExpiry([1000, 3000], 6000)).toBe(2000)
    expect(nextPreviewExpiry([1000], 6000)).toBeNull()
  })
})

const rectangle: RectangleShape = { id: 'r', kind: 'rectangle', x: 0, y: 0, width: 10, height: 10, strokeColor: '#000000', fillColor: 'transparent', strokeWidth: 2, order: 'a0' }
const arrow: ArrowShape = {
  id: 'ar',
  kind: 'arrow',
  x: 0,
  y: 0,
  width: 10,
  height: 0,
  strokeColor: '#000000',
  fillColor: 'transparent',
  strokeWidth: 2,
  order: 'a1',
  start: { x: 0, y: 0, attached: false },
  end: { x: 10, y: 0, attached: false },
} as ArrowShape

function committedFrom(shapes: readonly Shape[]): (id: string) => Shape | undefined {
  const byId = new Map(shapes.map((shape) => [shape.id, shape] as const))
  return (id) => byId.get(id)
}

describe('resolvePreview', () => {
  it('draws a moved Shape at the previewed geometry, from the committed Shape', () => {
    const preview: Preview = { kind: 'shapes', seq, shapes: [{ id: 'r', x: 50, y: 60, width: 10, height: 10 }] }
    const resolved = resolvePreview(preview, '#ff0000', committedFrom([rectangle]))
    expect(resolved).toEqual({ kind: 'ghosts', colour: '#ff0000', shapes: [{ ...rectangle, x: 50, y: 60 }] })
  })

  it('moves an arrow end with its box', () => {
    const preview: Preview = { kind: 'shapes', seq, shapes: [{ id: 'ar', x: 100, y: 0, width: 10, height: 0 }] }
    const resolved = resolvePreview(preview, '#ff0000', committedFrom([arrow]))
    expect(resolved?.kind === 'ghosts' ? resolved.shapes[0] : null).toMatchObject({
      start: { x: 100, y: 0 },
      end: { x: 110, y: 0 },
    })
  })

  it('skips Shapes the receiver does not have, and returns nothing when none are left', () => {
    const preview: Preview = { kind: 'shapes', seq, shapes: [{ id: 'missing', x: 0, y: 0, width: 1, height: 1 }] }
    expect(resolvePreview(preview, '#ff0000', committedFrom([rectangle]))).toBeNull()
  })

  it('resolves an arrow end drag against the committed arrow, and an arrow draft as it is', () => {
    const dragged: Preview = { kind: 'arrow', seq, id: 'ar', start: { x: 0, y: 0 }, end: { x: 4, y: 4 } }
    expect(resolvePreview(dragged, '#00ff00', committedFrom([arrow]))).toMatchObject({ kind: 'ghosts' })
    expect(resolvePreview(dragged, '#00ff00', committedFrom([rectangle]))).toBeNull()
    const draft: Preview = { kind: 'arrow', seq, id: null, start: { x: 1, y: 1 }, end: { x: 2, y: 2 } }
    expect(resolvePreview(draft, '#00ff00', committedFrom([]))).toEqual({
      kind: 'arrow',
      colour: '#00ff00',
      start: { x: 1, y: 1 },
      end: { x: 2, y: 2 },
    })
  })

  it('resolves every remote Preview and skips Participants without one', () => {
    const outline: Preview = { kind: 'outline', seq, shape: 'rectangle', box: { x: 0, y: 0, width: 5, height: 5 } }
    const resolved = resolveRemotePreviews(
      [{ colour: '#111111' }, { colour: '#222222', preview: outline }],
      committedFrom([]),
    )
    expect(resolved).toEqual([{ kind: 'outline', colour: '#222222', shape: 'rectangle', box: outline.box }])
  })
})
