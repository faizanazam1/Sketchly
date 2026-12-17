import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'
import * as Y from 'yjs'
import { boxesOverlap, shapeContainsPoint } from './geometry'
import {
  distanceToPolyline,
  freehandBoardPoints,
  isFreehandPoint,
  normalizeFreehand,
  strokeSize,
} from './freehand'
import type {
  Box,
  BoxChange,
  FreehandPoint,
  FreehandShape,
  Point,
  Shape,
  ShapeInput,
  Style,
} from './types'

/** Extra reach, in Board units, around a Shape's box when hit-testing a pointer. */
const HIT_TOLERANCE = 4

/** Called after each transaction with the IDs of the Shapes it changed (local or remote). */
export type ShapeChangeListener = (changedIds: ReadonlySet<string>) => void

const SHAPES_KEY = 'shapes'
/**
 * Yjs types the undo scope and change sets with `YEvent<any>`, which no concrete map event
 * satisfies under strict function types. Only identity matters here.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TrackedType = Y.AbstractType<Y.YEvent<any>>
/**
 * Delete tombstones: one key per delete Commit, `<shape id>|<random>`. They are tracked by undo
 * together with the Shape entries, so undoing a delete removes its own tombstone only. While any
 * tombstone exists for a Shape, the Shape stays deleted on every copy (delete wins).
 */
const TOMBSTONES_KEY = 'deletions'
const TOMBSTONE_SEPARATOR = '|'

export const DEFAULT_STYLE: Style = {
  strokeColor: '#1e1e1e',
  fillColor: 'transparent',
  strokeWidth: 2,
}

/**
 * The only code that reads or writes a Board's Yjs document.
 *
 * Every command is one transaction tagged with this model's own origin, so it is one
 * Commit and one undo step. Undo and redo only ever touch this origin's Commits.
 */
export class BoardModel {
  /** Exposed only so sync providers and the simulated network can exchange updates. */
  readonly doc: Y.Doc

  private readonly shapes: Y.Map<unknown>
  private readonly tombstones: Y.Map<unknown>
  /** Both maps are tracked by undo: an undone delete also removes its own tombstone. */
  private readonly scope: TrackedType[]
  private readonly origin: object = {}
  /** Origin of the transactions that re-apply deletes after a revival. Not tracked by undo. */
  private readonly enforcer: object = {}
  private readonly undoManager: Y.UndoManager
  private readonly listeners = new Set<ShapeChangeListener>()
  /** Stacking order of all valid Shapes. Rebuilt lazily after any change to the Shapes map. */
  private ordered: readonly Shape[] | null = null

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc
    this.shapes = doc.getMap<unknown>(SHAPES_KEY)
    this.tombstones = doc.getMap<unknown>(TOMBSTONES_KEY)
    this.scope = [this.shapes, this.tombstones] as unknown as TrackedType[]
    this.undoManager = new Y.UndoManager(this.scope, {
      trackedOrigins: new Set([this.origin]),
      // Every Commit is its own undo step, so no time-based merging.
      captureTimeout: 0,
    })
    this.shapes.observeDeep((events) => {
      this.ordered = null
      this.notify(changedIdsOf(this.shapes, events))
    })
    doc.on('afterTransaction', this.enforceDeletes)
  }

  /**
   * Create a Shape on top of the stack as one Commit. Returns the new Shape's ID.
   * A freehand stroke needs at least one finite point; its points are rounded here.
   */
  createShape(input: ShapeInput): string {
    return this.createShapes([input])[0]
  }

  /**
   * Create several Shapes on top of the stack, in the given order, as one Commit. Returns their IDs.
   * Creating many Shapes this way costs one transaction instead of one per Shape. Every input is
   * checked before anything is written, so an invalid input creates nothing.
   */
  createShapes(inputs: readonly ShapeInput[]): string[] {
    if (inputs.length === 0) return []
    const layouts = inputs.map((input) => layoutOf(input))
    let order = this.topOrder()
    const entries = inputs.map((input, i) => {
      order = generateKeyBetween(order, null)
      return { id: crypto.randomUUID(), input, layout: layouts[i], order }
    })
    this.commit(() => {
      for (const { id, input, layout, order: shapeOrder } of entries) {
        const entry = new Y.Map<unknown>()
        this.shapes.set(id, entry)
        entry.set('kind', input.kind)
        entry.set('x', layout.box.x)
        entry.set('y', layout.box.y)
        entry.set('width', layout.box.width)
        entry.set('height', layout.box.height)
        entry.set('strokeColor', input.strokeColor ?? DEFAULT_STYLE.strokeColor)
        entry.set('fillColor', input.fillColor ?? DEFAULT_STYLE.fillColor)
        entry.set('strokeWidth', input.strokeWidth ?? DEFAULT_STYLE.strokeWidth)
        entry.set('order', shapeOrder)
        if (layout.points) entry.set('points', layout.points)
      }
    })
    return entries.map((entry) => entry.id)
  }

  /**
   * Move and resize several Shapes as one Commit. Changes for Shapes that are no longer
   * present (deleted by anyone) are dropped, never re-created.
   */
  transformShapes(changes: readonly BoxChange[]): void {
    const live = changes.filter((change) => this.getShape(change.id) !== undefined)
    if (live.length === 0) return
    this.commit(() => {
      for (const change of live) {
        const entry = this.entryOf(change.id)
        entry?.set('x', change.x)
        entry?.set('y', change.y)
        entry?.set('width', change.width)
        entry?.set('height', change.height)
      }
    })
  }

  /** Set style properties on several Shapes as one Commit. Missing Shapes are skipped. */
  updateShapes(ids: readonly string[], props: Partial<Style>): void {
    const live = ids.filter((id) => this.getShape(id) !== undefined)
    if (live.length === 0 || Object.keys(props).length === 0) return
    this.commit(() => {
      for (const id of live) {
        const entry = this.entryOf(id)
        if (!entry) continue
        for (const [key, value] of Object.entries(props)) {
          if (value !== undefined) entry.set(key, value)
        }
      }
    })
  }

  /**
   * Move Shapes above every other Shape as one Commit. Their relative order is kept. Keys are
   * generated above the current maximum; equal keys from concurrent changes are ordered by ID.
   */
  bringToFront(ids: readonly string[]): void {
    const selected = this.liveInStackOrder(ids)
    if (selected.length === 0) return
    const keys = generateNKeysBetween(this.topOrder(), null, selected.length)
    this.setOrders(selected, keys)
  }

  /**
   * Move Shapes below every other Shape as one Commit. Their relative order is kept. Keys are
   * generated below the current minimum; equal keys from concurrent changes are ordered by ID.
   */
  sendToBack(ids: readonly string[]): void {
    const selected = this.liveInStackOrder(ids)
    if (selected.length === 0) return
    const keys = generateNKeysBetween(null, this.bottomOrder(), selected.length)
    this.setOrders(selected, keys)
  }

  /** Delete Shapes as one Commit. IDs that are already gone are ignored. */
  deleteShapes(ids: readonly string[]): void {
    const present = ids.filter((id) => this.shapes.has(id))
    if (present.length === 0) return
    this.commit(() => {
      for (const id of present) {
        this.shapes.delete(id)
        this.tombstones.set(`${id}${TOMBSTONE_SEPARATOR}${crypto.randomUUID()}`, true)
      }
    })
  }

  /**
   * Shapes under the point, topmost first. Rectangles and ellipses are hit inside their outline
   * (plus `tolerance` Board units); a freehand stroke is hit near its line. The tolerance defaults
   * to a few Board units; callers at other zoom levels pass their own.
   */
  shapesAtPoint(point: Point, tolerance = HIT_TOLERANCE): Shape[] {
    return this.getShapes()
      .filter((shape) => isHit(shape, point, tolerance))
      .reverse()
  }

  /** Shapes whose box overlaps the rectangle, in stacking order (bottom first). */
  shapesInRect(rect: Box): Shape[] {
    return this.getShapes().filter((shape) => boxesOverlap(shape, rect))
  }

  undo(): void {
    this.undoManager.undo()
  }

  redo(): void {
    this.undoManager.redo()
  }

  canUndo(): boolean {
    return this.undoManager.canUndo()
  }

  canRedo(): boolean {
    return this.undoManager.canRedo()
  }

  /**
   * All valid Shapes in stacking order (by order key, then ID). Malformed entries are skipped.
   * The sorted list is cached and rebuilt after the next change to the Shapes, local or remote.
   */
  getShapes(): readonly Shape[] {
    if (this.ordered === null) {
      const result: Shape[] = []
      this.shapes.forEach((value, id) => {
        const shape = value instanceof Y.Map ? readShape(id, value) : undefined
        if (shape) result.push(shape)
      })
      this.ordered = result.sort(compareShapes)
    }
    return this.ordered
  }

  getShape(id: string): Shape | undefined {
    const value = this.shapes.get(id)
    return value instanceof Y.Map ? readShape(id, value) : undefined
  }

  /** Register a listener for changes; returns the function that removes it. */
  subscribe(listener: ShapeChangeListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** The encoded full state of this copy (Yjs update from an empty state vector). */
  encodeState(): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc)
  }

  /**
   * A short fingerprint of this copy's state. Copies that have seen exactly the same
   * Commits have equal fingerprints, however each copy received them.
   *
   * `encodeState()` bytes are not canonical (their layout depends on the order updates
   * were applied), so this hashes a Yjs snapshot instead: the state vector plus the
   * sorted delete set, which together identify the document state.
   */
  fingerprint(): string {
    return fingerprintBytes(Y.encodeSnapshot(Y.snapshot(this.doc)))
  }

  private commit(change: () => void): void {
    this.doc.transact(change, this.origin)
  }

  /** The Shape's Yjs entry, if the ID maps to a valid Shape right now. */
  private entryOf(id: string): Y.Map<unknown> | undefined {
    const value = this.shapes.get(id)
    return value instanceof Y.Map && this.getShape(id) !== undefined ? value : undefined
  }

  /**
   * After any change: a Shape that still has a delete tombstone must not be visible, even when
   * an undo or a concurrent edit revived its entry. The enforcing deletes are not tracked by undo.
   */
  private readonly enforceDeletes = (transaction: Y.Transaction): void => {
    if (transaction.origin === this.enforcer) return
    if (!this.scope.some((type) => transaction.changed.has(type))) return
    const deleted = new Set<string>()
    this.tombstones.forEach((_value, key) => deleted.add(idOfTombstone(key)))
    const revived = [...deleted].filter((id) => this.shapes.has(id))
    if (revived.length === 0) return
    this.doc.transact(() => {
      for (const id of revived) this.shapes.delete(id)
    }, this.enforcer)
  }

  private topOrder(): string | null {
    const shapes = this.getShapes()
    return shapes.length > 0 ? shapes[shapes.length - 1].order : null
  }

  private bottomOrder(): string | null {
    const shapes = this.getShapes()
    return shapes.length > 0 ? shapes[0].order : null
  }

  /** The live Shapes among the IDs, in their current stacking order. */
  private liveInStackOrder(ids: readonly string[]): Shape[] {
    const wanted = new Set(ids)
    return this.getShapes().filter((shape) => wanted.has(shape.id))
  }

  /** Give each Shape the matching key, as one Commit. Shapes that are gone are skipped. */
  private setOrders(shapes: readonly Shape[], keys: readonly string[]): void {
    this.commit(() => {
      shapes.forEach((shape, i) => {
        this.entryOf(shape.id)?.set('order', keys[i])
      })
    })
  }

  private notify(changedIds: Set<string>): void {
    if (changedIds.size === 0) return
    for (const listener of this.listeners) listener(changedIds)
  }
}

/** Non-cryptographic 64-bit-style fingerprint (two FNV-1a passes), hex. */
export function fingerprintBytes(bytes: Uint8Array): string {
  return fnv1a(bytes, 0x811c9dc5) + fnv1a(bytes, 0x9e3779b9)
}

function fnv1a(bytes: Uint8Array, seed: number): string {
  let hash = seed
  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function changedIdsOf(shapes: Y.Map<unknown>, events: Y.YEvent<Y.AbstractType<unknown>>[]): Set<string> {
  const ids = new Set<string>()
  for (const event of events) {
    if (event.target === shapes) {
      for (const key of (event as Y.YMapEvent<unknown>).keysChanged) ids.add(String(key))
    } else if (event.path.length > 0) {
      ids.add(String(event.path[0]))
    }
  }
  return ids
}

function idOfTombstone(key: string): string {
  const separator = key.indexOf(TOMBSTONE_SEPARATOR)
  return separator < 0 ? key : key.slice(0, separator)
}

function compareShapes(a: Shape, b: Shape): number {
  if (a.order !== b.order) return a.order < b.order ? -1 : 1
  if (a.id === b.id) return 0
  return a.id < b.id ? -1 : 1
}

/** The stored box and, for freehand, the rounded points. Throws on an input with no usable points. */
function layoutOf(input: ShapeInput): { box: Box; points?: FreehandPoint[] } {
  if (input.kind !== 'freehand') {
    return { box: { x: input.x, y: input.y, width: input.width, height: input.height } }
  }
  const normalized = normalizeFreehand(input.points)
  if (!normalized) throw new Error('A freehand stroke needs at least one finite point')
  return normalized
}

function isHit(shape: Shape, point: Point, tolerance: number): boolean {
  if (shape.kind === 'freehand') {
    return distanceToPolyline(point, freehandBoardPoints(shape)) <= strokeSize(shape.strokeWidth) / 2 + tolerance
  }
  return shapeContainsPoint(shape, point, tolerance)
}

function readShape(id: string, entry: Y.Map<unknown>): Shape | undefined {
  switch (entry.get('kind')) {
    case 'rectangle':
      return readBoxShape(id, entry, 'rectangle')
    case 'ellipse':
      return readBoxShape(id, entry, 'ellipse')
    case 'freehand':
      return readFreehand(id, entry)
    default:
      return undefined
  }
}

function readFreehand(id: string, entry: Y.Map<unknown>): FreehandShape | undefined {
  const box = readBox(entry)
  const style = readStyle(entry)
  const order = entry.get('order')
  const points = readPoints(entry.get('points'))
  if (!box || !style || typeof order !== 'string' || !points) return undefined
  return { id, kind: 'freehand', order, ...box, ...style, points }
}

/** The valid points of a stored freehand value. Malformed points are skipped; none left means malformed. */
function readPoints(value: unknown): FreehandPoint[] | undefined {
  if (!Array.isArray(value)) return undefined
  const points = value
    .filter(isFreehandPoint)
    .map((point): FreehandPoint => [point[0], point[1], point[2]])
  return points.length > 0 ? points : undefined
}

/** A Shape whose geometry is just its box (rectangle, ellipse). */
function readBoxShape(id: string, entry: Y.Map<unknown>, kind: 'rectangle' | 'ellipse'): Shape | undefined {
  const box = readBox(entry)
  const style = readStyle(entry)
  const order = entry.get('order')
  if (!box || !style || typeof order !== 'string') return undefined
  return { id, kind, order, ...box, ...style }
}

function readBox(entry: Y.Map<unknown>): Box | undefined {
  const x = entry.get('x')
  const y = entry.get('y')
  const width = entry.get('width')
  const height = entry.get('height')
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(width) || !isFiniteNumber(height)) {
    return undefined
  }
  return { x, y, width, height }
}

function readStyle(entry: Y.Map<unknown>): Style | undefined {
  const strokeColor = entry.get('strokeColor')
  const fillColor = entry.get('fillColor')
  const strokeWidth = entry.get('strokeWidth')
  if (typeof strokeColor !== 'string' || typeof fillColor !== 'string') return undefined
  if (!isFiniteNumber(strokeWidth)) return undefined
  return { strokeColor, fillColor, strokeWidth }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}
