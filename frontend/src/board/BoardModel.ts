import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'
import * as Y from 'yjs'
import { boxesOverlap, distanceToSegment, shapeContainsPoint } from './geometry'
import {
  attachOf,
  boxOfPoints,
  isDangling,
  mapPoint,
  resolveArrowEnds,
  storeArrowEnd,
  type StoredArrow,
  type StoredArrowEnd,
  type TargetOf,
} from './arrows'
import {
  distanceToPolyline,
  freehandBoardPoints,
  isFreehandPoint,
  normalizeFreehand,
  strokeSize,
} from './freehand'
import { isArrowheads, isGeoKind } from './types'
import type {
  ArrowShape,
  ArrowStyle,
  Box,
  BoxChange,
  FreehandPoint,
  FreehandShape,
  GeoKind,
  Point,
  ShapeInput,
  ShapeProps,
  Shape,
  Style,
  StickyShape,
  TextShape,
} from './types'

/** Input for creating an arrow. Bound ends give the target ID and attach point; see `board/arrows.ts`. */
export type ArrowInput = {
  readonly start: StoredArrowEnd
  readonly end: StoredArrowEnd
} & Partial<Style & ArrowStyle>

/** Which end of an arrow a command writes. */
export type ArrowEndName = 'start' | 'end'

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

export const DEFAULT_FONT_SIZE = 20
export const DEFAULT_STICKY_COLOR = '#ffec99'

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

  /**
   * The browser ID recorded as `createdBy` on the Shapes this model creates, or null to record none.
   * Set by the Board page from `presence/identity.ts`; the lab and tests leave it unset.
   */
  readonly authorId: string | null

  constructor(doc: Y.Doc = new Y.Doc(), options: { readonly authorId?: string } = {}) {
    this.authorId = options.authorId ?? null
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
      this.notify(this.withBoundArrows(changedIdsOf(this.shapes, events)))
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
        if (this.authorId !== null) entry.set('createdBy', this.authorId)
        entry.set('x', layout.box.x)
        entry.set('y', layout.box.y)
        entry.set('width', layout.box.width)
        entry.set('height', layout.box.height)
        entry.set('strokeColor', input.strokeColor ?? DEFAULT_STYLE.strokeColor)
        entry.set('fillColor', input.fillColor ?? DEFAULT_STYLE.fillColor)
        entry.set('strokeWidth', input.strokeWidth ?? DEFAULT_STYLE.strokeWidth)
        entry.set('order', shapeOrder)
        if (layout.points) entry.set('points', layout.points)
        if (input.kind === 'text' || input.kind === 'sticky') {
          entry.set('fontSize', input.fontSize ?? DEFAULT_FONT_SIZE)
          entry.set('text', new Y.Text())
        }
        if (input.kind === 'sticky') entry.set('stickyColor', input.stickyColor ?? DEFAULT_STICKY_COLOR)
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
      const moving = new Set(live.map((change) => change.id))
      // Arrows in the batch, as drawn before any write in this Commit.
      const drawnBefore = new Map<string, ArrowShape>()
      for (const change of live) {
        const shape = this.getShape(change.id)
        if (shape?.kind === 'arrow') drawnBefore.set(change.id, shape)
      }
      for (const change of live) {
        const entry = this.entryOf(change.id)
        if (!entry) continue
        const drawn = drawnBefore.get(change.id)
        if (drawn) {
          this.moveArrow(change.id, entry, drawn, change, moving)
          continue
        }
        entry.set('x', change.x)
        entry.set('y', change.y)
        entry.set('width', change.width)
        entry.set('height', change.height)
      }
      this.refreshBindings(moving)
    })
  }

  /**
   * Set style properties on several Shapes as one Commit. Missing Shapes are skipped. A property
   * a Shape's kind does not have (font size on a rectangle) is skipped for that Shape.
   */
  updateShapes(ids: readonly string[], props: ShapeProps): void {
    const targets = ids.flatMap((id) => {
      const shape = this.getShape(id)
      const entry = shape ? this.entryOf(id) : undefined
      return shape && entry ? [{ kind: shape.kind, entry }] : []
    })
    const entries = Object.entries(props).filter(
      (pair): pair is [string, string | number] => isStorableProp(pair[1]),
    )
    if (targets.length === 0 || entries.length === 0) return
    this.commit(() => {
      for (const { kind, entry } of targets) {
        for (const [key, value] of entries) {
          if (appliesTo(kind, key)) entry.set(key, value)
        }
      }
      this.settleDanglingEnds(ids)
    })
  }

  /**
   * Insert text into a text or sticky Shape as one Commit (one keystroke or paste). `index` is a
   * position in UTF-16 code units, clamped to the text. Dropped if the Shape is gone.
   */
  insertText(id: string, index: number, text: string): void {
    const shared = this.sharedTextOf(id)
    if (!shared || text.length === 0 || !Number.isFinite(index)) return
    const at = clampIndex(index, shared.length)
    this.commit(() => shared.insert(at, text))
  }

  /**
   * Replace `deleteLength` code units at `index` with `insert`, as one Commit (one undo step), so
   * a keystroke over a selection is a single step. Clamped to the text. Dropped if the Shape is gone.
   */
  replaceText(id: string, index: number, deleteLength: number, insert: string): void {
    const shared = this.sharedTextOf(id)
    if (!shared || !Number.isFinite(index) || !Number.isFinite(deleteLength)) return
    const at = clampIndex(index, shared.length)
    const count = Math.min(Math.max(0, Math.floor(deleteLength)), shared.length - at)
    if (count === 0 && insert.length === 0) return
    this.commit(() => {
      if (count > 0) shared.delete(at, count)
      if (insert.length > 0) shared.insert(at, insert)
    })
  }

  /**
   * Delete `length` code units of text starting at `index` as one Commit. Clamped to the text.
   * Dropped if the Shape is gone.
   */
  deleteText(id: string, index: number, length: number): void {
    const shared = this.sharedTextOf(id)
    if (!shared || !Number.isFinite(index) || !Number.isFinite(length)) return
    const at = clampIndex(index, shared.length)
    const count = Math.min(Math.max(0, Math.floor(length)), shared.length - at)
    if (count === 0) return
    this.commit(() => shared.delete(at, count))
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

  /** The IDs of the Shapes this model's author drew, in stacking order. None without an author. */
  ownShapeIds(): string[] {
    if (this.authorId === null) return []
    return this.getShapes()
      .filter((shape) => shape.createdBy === this.authorId)
      .map((shape) => shape.id)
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
        const shape = value instanceof Y.Map ? this.readAny(id, value) : undefined
        if (shape) result.push(shape)
      })
      this.ordered = result.sort(compareShapes)
    }
    return this.ordered
  }

  getShape(id: string): Shape | undefined {
    const value = this.shapes.get(id)
    return value instanceof Y.Map ? this.readAny(id, value) : undefined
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

  /**
   * Create an arrow as one Commit. A bound end whose target is missing (or not a Shape that can be
   * bound, such as an arrow) is stored as a dangling binding at the position given.
   */
  createArrow(input: ArrowInput): string {
    const id = crypto.randomUUID()
    const order = generateKeyBetween(this.topOrder(), null)
    this.commit(() => {
      const startAttach = attachOf(input.start, this.targetOf)
      const endAttach = attachOf(input.end, this.targetOf)
      const start = storeArrowEnd(input.start, endAttach, this.targetOf)
      const end = storeArrowEnd(input.end, startAttach, this.targetOf)
      const entry = new Y.Map<unknown>()
      this.shapes.set(id, entry)
      entry.set('kind', 'arrow')
      if (this.authorId !== null) entry.set('createdBy', this.authorId)
      entry.set('strokeColor', input.strokeColor ?? DEFAULT_STYLE.strokeColor)
      entry.set('fillColor', input.fillColor ?? DEFAULT_STYLE.fillColor)
      entry.set('strokeWidth', input.strokeWidth ?? DEFAULT_STYLE.strokeWidth)
      entry.set('order', order)
      entry.set('start', start)
      entry.set('end', end)
      // Arrows without the property have a head at their end, so the default is not stored.
      if (input.arrowheads && input.arrowheads !== 'end') entry.set('arrowheads', input.arrowheads)
      writeArrowBox(entry, start, end)
    })
    return id
  }

  /**
   * Attach, detach or move one end of an arrow as one Commit. Attaching to a Shape that is not
   * there stores a dangling binding at the given position. A dangling other end becomes a free
   * point at its last position. Does nothing if the ID is not an arrow.
   */
  setArrowEnd(id: string, which: ArrowEndName, end: StoredArrowEnd): void {
    const arrow = this.arrowEntry(id)
    if (!arrow) return
    this.commit(() => {
      const { entry, raw } = arrow
      const otherName: ArrowEndName = which === 'start' ? 'end' : 'start'
      const other = which === 'start' ? raw.end : raw.start
      const stored = storeArrowEnd(end, attachOf(other, this.targetOf), this.targetOf)
      const settledOther: StoredArrowEnd = isDangling(other, this.targetOf)
        ? { type: 'free', x: other.x, y: other.y }
        : other
      if (settledOther !== other) entry.set(otherName, settledOther)
      entry.set(which, stored)
      const start = which === 'start' ? stored : settledOther
      const finalEnd = which === 'end' ? stored : settledOther
      writeArrowBox(entry, start, finalEnd)
    })
  }

  private commit(change: () => void): void {
    this.doc.transact(change, this.origin)
  }

  /** The shared text of a live text or sticky Shape, if the ID maps to one. */
  private sharedTextOf(id: string): Y.Text | undefined {
    const shape = this.getShape(id)
    if (!shape || (shape.kind !== 'text' && shape.kind !== 'sticky')) return undefined
    const text = this.entryOf(id)?.get('text')
    return text instanceof Y.Text ? text : undefined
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
      this.settleDanglingEnds(shapes.map((shape) => shape.id))
    })
  }

  /** Looks up a live Shape that an arrow end may bind to. Arrows are never bound targets. */
  private readonly targetOf: TargetOf = (id) => {
    const value = this.shapes.get(id)
    return value instanceof Y.Map ? readShape(id, value) : undefined
  }

  /** Any valid Shape from its entry; arrows come back with their ends resolved against current targets. */
  private readAny(id: string, entry: Y.Map<unknown>): Shape | undefined {
    if (entry.get('kind') !== 'arrow') return readShape(id, entry)
    const raw = readStoredArrow(id, entry)
    return raw ? resolveStored(raw, this.targetOf) : undefined
  }

  /** The stored arrow entry for an ID, with its stored ends, or undefined if the ID is not a valid arrow. */
  private arrowEntry(id: string): { entry: Y.Map<unknown>; raw: StoredArrow } | undefined {
    const entry = this.shapes.get(id)
    if (!(entry instanceof Y.Map) || entry.get('kind') !== 'arrow') return undefined
    const raw = readStoredArrow(id, entry)
    return raw ? { entry, raw } : undefined
  }

  /**
   * Arrow ends that bind to a missing target are rewritten as free points at their last position.
   * Called by every Commit that touches an arrow (style, stacking, transform).
   */
  private settleDanglingEnds(ids: readonly string[]): void {
    for (const id of ids) {
      const arrow = this.arrowEntry(id)
      if (!arrow) continue
      const { entry, raw } = arrow
      if (isDangling(raw.start, this.targetOf)) entry.set('start', { type: 'free', x: raw.start.x, y: raw.start.y })
      if (isDangling(raw.end, this.targetOf)) entry.set('end', { type: 'free', x: raw.end.x, y: raw.end.y })
    }
  }

  /**
   * Moving or resizing an arrow detaches its bound ends at their drawn positions, which then move
   * with it. A bound end whose target is in the same batch stays bound and is refreshed afterwards.
   */
  private moveArrow(id: string, entry: Y.Map<unknown>, drawn: ArrowShape, to: Box, moving: ReadonlySet<string>): void {
    const raw = this.arrowEntry(id)?.raw
    if (!raw) return
    const from: Box = drawn
    const settle = (stored: StoredArrowEnd, drawnEnd: Point): StoredArrowEnd => {
      if (stored.type === 'bound' && moving.has(stored.shapeId)) return stored
      const moved = mapPoint(drawnEnd, from, to)
      return { type: 'free', x: moved.x, y: moved.y }
    }
    const start = settle(raw.start, drawn.start)
    const end = settle(raw.end, drawn.end)
    entry.set('start', start)
    entry.set('end', end)
    writeArrowBox(entry, start, end)
  }

  /**
   * Refresh the last position of every bound end whose target just moved, so a later delete of
   * that target leaves the arrow where it was last seen. Runs inside the same Commit.
   */
  private refreshBindings(moving: ReadonlySet<string>): void {
    this.shapes.forEach((value, id) => {
      if (!(value instanceof Y.Map) || value.get('kind') !== 'arrow') return
      const raw = readStoredArrow(id, value)
      if (!raw) return
      const touches = [raw.start, raw.end].some((end) => end.type === 'bound' && moving.has(end.shapeId))
      if (!touches) return
      const drawn = resolveArrowEnds(raw.start, raw.end, this.targetOf)
      const refresh = (stored: StoredArrowEnd, at: Point): StoredArrowEnd => {
        if (stored.type !== 'bound' || !moving.has(stored.shapeId)) return stored
        return stored.x === at.x && stored.y === at.y ? stored : { ...stored, x: at.x, y: at.y }
      }
      const start = refresh(raw.start, drawn.start)
      const end = refresh(raw.end, drawn.end)
      if (start !== raw.start) value.set('start', start)
      if (end !== raw.end) value.set('end', end)
      writeArrowBox(value, start, end)
    })
  }

  /**
   * An arrow's drawn ends depend on its targets, so an arrow with a bound end on a changed Shape
   * counts as changed too (its painted region moves with the target).
   */
  private withBoundArrows(changedIds: Set<string>): Set<string> {
    if (changedIds.size === 0) return changedIds
    this.shapes.forEach((value, id) => {
      if (!(value instanceof Y.Map) || value.get('kind') !== 'arrow') return
      const raw = readStoredArrow(id, value)
      if (!raw) return
      if ([raw.start, raw.end].some((end) => end.type === 'bound' && changedIds.has(end.shapeId))) {
        changedIds.add(id)
      }
    })
    return changedIds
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

/** Whether a property value can be stored: finite numbers and strings. */
function isStorableProp(value: unknown): value is string | number {
  return typeof value === 'number' ? Number.isFinite(value) : typeof value === 'string'
}

/** Which kinds a stored property applies to. Style properties apply to every kind. */
function appliesTo(kind: Shape['kind'], key: string): boolean {
  if (key === 'fontSize') return kind === 'text' || kind === 'sticky'
  if (key === 'stickyColor') return kind === 'sticky'
  if (key === 'arrowheads') return kind === 'arrow'
  return true
}

function clampIndex(index: number, length: number): number {
  return Math.min(Math.max(0, Math.floor(index)), length)
}

function isHit(shape: Shape, point: Point, tolerance: number): boolean {
  if (shape.kind === 'arrow') {
    return distanceToSegment(point, shape.start, shape.end) <= shape.strokeWidth / 2 + tolerance
  }
  if (shape.kind === 'freehand') {
    return distanceToPolyline(point, freehandBoardPoints(shape)) <= strokeSize(shape.strokeWidth) / 2 + tolerance
  }
  return shapeContainsPoint(shape, point, tolerance)
}

/** Sets an arrow's stored box to the bounding box of its stored end positions. */
function writeArrowBox(entry: Y.Map<unknown>, start: StoredArrowEnd, end: StoredArrowEnd): void {
  const box = boxOfPoints([start, end])
  entry.set('x', box.x)
  entry.set('y', box.y)
  entry.set('width', box.width)
  entry.set('height', box.height)
}

/** An arrow as stored, or undefined if any of its properties or ends is malformed. */
function readStoredArrow(id: string, entry: Y.Map<unknown>): StoredArrow | undefined {
  const box = readBox(entry)
  const style = readStyle(entry)
  const order = entry.get('order')
  const start = readStoredEnd(entry.get('start'))
  const end = readStoredEnd(entry.get('end'))
  if (!box || !style || typeof order !== 'string' || !start || !end) return undefined
  const stored = entry.get('arrowheads')
  const arrowheads = isArrowheads(stored) ? stored : 'end'
  const arrow: StoredArrow = { id, kind: 'arrow', order, ...box, ...style, arrowheads, start, end }
  return withAuthor(arrow, entry)
}

/** The Shape with the author its entry records, if any. */
function withAuthor<T extends { readonly createdBy?: string }>(shape: T, entry: Y.Map<unknown>): T {
  const author = entry.get('createdBy')
  return typeof author === 'string' ? { ...shape, createdBy: author } : shape
}

function readStoredEnd(value: unknown): StoredArrowEnd | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const end = value as Record<string, unknown>
  if (end.type === 'free' && isFiniteNumber(end.x) && isFiniteNumber(end.y)) {
    return { type: 'free', x: end.x, y: end.y }
  }
  if (
    end.type === 'bound' &&
    typeof end.shapeId === 'string' &&
    isFiniteNumber(end.ax) &&
    isFiniteNumber(end.ay) &&
    isFiniteNumber(end.x) &&
    isFiniteNumber(end.y)
  ) {
    return { type: 'bound', shapeId: end.shapeId, ax: end.ax, ay: end.ay, x: end.x, y: end.y }
  }
  return undefined
}

/** The query form of a stored arrow: its ends resolved against the targets' current geometry. */
function resolveStored(raw: StoredArrow, targetOf: TargetOf): ArrowShape {
  const ends = resolveArrowEnds(raw.start, raw.end, targetOf)
  const box = boxOfPoints([ends.start, ends.end])
  return { ...raw, ...box, start: ends.start, end: ends.end }
}

function readShape(id: string, entry: Y.Map<unknown>): Shape | undefined {
  const shape = readShapeBody(id, entry)
  return shape && withAuthor(shape, entry)
}

function readShapeBody(id: string, entry: Y.Map<unknown>): Shape | undefined {
  switch (entry.get('kind')) {
    case 'freehand':
      return readFreehand(id, entry)
    case 'text':
      return readTextShape(id, entry)
    case 'sticky':
      return readStickyShape(id, entry)
    default: {
      const kind = entry.get('kind')
      return isGeoKind(kind) ? readBoxShape(id, entry, kind) : undefined
    }
  }
}

/** The shared text of a text or sticky entry as a string. Undefined if the value is not a Y.Text. */
function readSharedText(entry: Y.Map<unknown>): string | undefined {
  const text = entry.get('text')
  return text instanceof Y.Text ? text.toString() : undefined
}

function readTextShape(id: string, entry: Y.Map<unknown>): TextShape | undefined {
  const box = readBox(entry)
  const style = readStyle(entry)
  const order = entry.get('order')
  const fontSize = entry.get('fontSize')
  const text = readSharedText(entry)
  if (!box || !style || typeof order !== 'string' || !isFiniteNumber(fontSize) || text === undefined) return undefined
  return { id, kind: 'text', order, ...box, ...style, fontSize, text }
}

function readStickyShape(id: string, entry: Y.Map<unknown>): StickyShape | undefined {
  const box = readBox(entry)
  const style = readStyle(entry)
  const order = entry.get('order')
  const fontSize = entry.get('fontSize')
  const stickyColor = entry.get('stickyColor')
  const text = readSharedText(entry)
  if (!box || !style || typeof order !== 'string' || !isFiniteNumber(fontSize)) return undefined
  if (typeof stickyColor !== 'string' || text === undefined) return undefined
  return { id, kind: 'sticky', order, ...box, ...style, fontSize, stickyColor, text }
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

/** A geometric Shape: its geometry is just its box. */
function readBoxShape(id: string, entry: Y.Map<unknown>, kind: GeoKind): Shape | undefined {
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
