import { DEFAULT_FONT_SIZE, DEFAULT_STICKY_COLOR, DEFAULT_STYLE, type BoardModel } from '../board/BoardModel'
import { boxOfPoints, mapPoint } from '../board/arrows'
import { inflate, unionBoxes } from '../board/geometry'
import type { Arrowheads, Box, Point, Shape, ShapeKind, ShapeProps, Style } from '../board/types'
import type { Presence } from '../presence/Presence'
import { arrowWithEnds, bodyOfGesture, resolveRemotePreviews } from '../presence/preview'
import { DEFAULT_TOOL, findTool, type ToolId } from '../tools/registry'
import { Selection } from '../tools/selection'
import {
  EMPTY_OVERLAY,
  type Gesture,
  type Modifiers,
  type Overlay,
  type PointerSample,
  type ToolContext,
  type ToolDefinition,
} from '../tools/types'
import {
  Camera,
  type CameraState,
  boardBoxToScreen,
  clampZoom,
  sameCamera,
  screenToBoard,
} from './Camera'
import { ARROW_DRAFT_SLACK, Renderer, type Scene, draftBounds, paintedBounds, remoteOverlayBox } from './Renderer'
import { TextEditor } from './TextEditor'
import './canvas.css'

/** What the toolbar shows. Replaced (not mutated) on every change. */
export interface ViewState {
  readonly toolId: ToolId
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly selectedCount: number
  /**
   * What the Style panel edits: the selection, or (with nothing selected and a drawing tool active)
   * the style of the next Shape that tool draws. Null shows no panel. The `selected*` fields below
   * describe the first selected Shape, or the next Shape when the target is the tool.
   */
  readonly styleTarget: 'selection' | 'tool' | null
  /** Style of the first selected Shape, or null when nothing is selected. */
  readonly selectedStyle: Style | null
  /** Kind of the first selected Shape, or null when nothing is selected. */
  readonly selectedKind: ShapeKind | null
  /** Font size of the first selected Shape when it is text or a sticky note, else null. */
  readonly selectedFontSize: number | null
  /** Colour of the first selected Shape when it is a sticky note, else null. */
  readonly selectedStickyColor: string | null
  /** Arrowheads of the first selected Shape when it is an arrow, else null. */
  readonly selectedArrowheads: Arrowheads | null
  /** Why this Participant cannot change the Board right now, or null when it can. */
  readonly readOnlyReason: string | null
}

/** Timings and counts of repaints since the last reset. Read by the development test hook. */
export interface RedrawStats {
  readonly paints: number
  readonly fullPaints: number
  readonly totalMs: number
  readonly maxMs: number
  readonly lastMs: number
  readonly lastFull: boolean
  /** Shapes drawn by the last paint (culled Shapes are not counted). */
  readonly lastShapesDrawn: number
}

type ViewListener = (state: ViewState) => void

/** Slack added around a repaint rectangle, in CSS pixels, for selection outlines and handles. */
const REPAINT_PADDING_PX = 12
/** A dirty region covering more than this share of the canvas is repainted in full. */
const FULL_REPAINT_SHARE = 0.5
/** Wheel zoom per unit of deltaY (after normalising to pixels). */
const WHEEL_ZOOM_RATE = 0.002
/** Multiplier to turn wheel line and page deltas into pixels. */
const WHEEL_LINE_PX = 16
/** Pressure reported for mouse and touch, which have none. */
const MOUSE_PRESSURE = 0.5

type Paint = { readonly kind: 'skip' } | { readonly kind: 'full' } | { readonly kind: 'region'; readonly clip: Box }
const SKIP: Paint = { kind: 'skip' }
const FULL: Paint = { kind: 'full' }

/**
 * What a pointer is doing. A press starts one of these, and a second pointer during a tool
 * gesture cancels the tool and switches to pinch.
 */
type Mode =
  | { readonly kind: 'idle' }
  | { readonly kind: 'tool'; readonly pointerId: number }
  | { readonly kind: 'pan'; readonly pointerId: number }
  | { readonly kind: 'pinch'; startZoom: number; startDistance: number; anchor: Point }

/**
 * Wires one canvas to one Board model. It owns the local camera, routes pointer and wheel input
 * (tools receive Board coordinates), and repaints only the regions that changed.
 * Selection is local UI state, held here, not in the Board.
 *
 * Input: wheel with Ctrl (and trackpad pinch, which browsers report as Ctrl+wheel) zooms about
 * the cursor. A plain wheel pans. Space+drag or middle-button drag pans. Two pointers pinch-zoom
 * and pan; a single pointer (mouse, pen or touch) uses the active tool.
 */
export class BoardView {
  readonly selection = new Selection()

  private readonly renderer: Renderer
  private readonly camera = new Camera()
  private readonly controller = new AbortController()
  private readonly unsubscribeBoard: () => void
  private readonly unsubscribeSelection: () => void
  private readonly unsubscribePresence: () => void
  private readonly resizeObserver: ResizeObserver
  private readonly listeners = new Set<ViewListener>()
  private readonly pointers = new Map<number, Point>()
  private mode: Mode = { kind: 'idle' }
  private spaceHeld = false
  private frame: number | null = null
  private toolId: ToolId = DEFAULT_TOOL
  private gesture: Gesture | null = null
  private state: ViewState
  /** The last style chosen in the Style panel; applied to new Shapes. Empty means Board defaults. */
  private newShapeStyle: ShapeProps = {}
  private editor: TextEditor | null = null
  /** Why the Board is read-only for this Participant (a Viewer, a Locked Board...), or null. */
  private readOnlyReason: string | null = null

  /**
   * Repaint bookkeeping. `paintedBounds` holds each Shape's painted box in Board units, as last
   * drawn, and is updated only for IDs that may have changed: those reported by the Board, those
   * under the gesture now, and those that were under it last frame.
   */
  private readonly paintedBounds = new Map<string, Box>()
  private paintedOverlay: Box | null = null
  /**
   * Set when the gesture in progress has changed what it shows since the last paint. Its overlay box
   * alone cannot tell: a stroke that doubles back inside the area it already covers keeps the same box,
   * and its new ink must still be painted.
   */
  private overlayChanged = false
  private paintedCamera: CameraState | null = null
  private overlayIds = new Set<string>()
  private changedIds = new Set<string>()
  private primed = false
  private needsFullPaint = true
  private stats: RedrawStats = emptyStats()

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly board: BoardModel,
    private readonly presence: Presence | null = null,
  ) {
    this.renderer = new Renderer(canvas)
    this.renderer.resize()
    this.state = this.snapshot()
    this.unsubscribeBoard = board.subscribe((ids) => this.onBoardChanged(ids))
    this.unsubscribeSelection = this.selection.subscribe(() => {
      this.presence?.setSelection(this.selection.list())
      this.publish()
      this.scheduleDraw()
    })
    // Other Participants' presence changes repaint only the regions they paint, through draw().
    this.unsubscribePresence = presence?.subscribe(() => this.scheduleDraw()) ?? (() => undefined)
    const signal = this.controller.signal
    canvas.addEventListener('pointerdown', this.onPointerDown, { signal })
    canvas.addEventListener('pointermove', this.onPointerMove, { signal })
    canvas.addEventListener('pointerup', this.onPointerUp, { signal })
    canvas.addEventListener('pointercancel', this.onPointerCancel, { signal })
    canvas.addEventListener('pointerleave', this.onPointerLeave, { signal })
    canvas.addEventListener('wheel', this.onWheel, { signal, passive: false })
    canvas.addEventListener('mousedown', preventMiddleButtonScroll, { signal })
    canvas.addEventListener('dblclick', this.onDoubleClick, { signal })
    window.addEventListener('keydown', this.onKeyDown, { signal })
    window.addEventListener('keyup', this.onKeyUp, { signal })
    window.addEventListener('blur', this.onBlur, { signal })
    this.resizeObserver = new ResizeObserver(() => {
      this.renderer.resize()
      this.needsFullPaint = true
      this.scheduleDraw()
    })
    this.resizeObserver.observe(canvas)
    // Board text is set in the bundled font. Text painted before it finished loading used a
    // fallback face, so repaint everything once the font is in.
    document.fonts?.addEventListener('loadingdone', () => this.repaintAll(), { signal })
    void document.fonts?.ready.then(() => {
      if (!signal.aborted) this.repaintAll()
    })
    this.scheduleDraw()
  }

  get activeTool(): ToolDefinition {
    return findTool(this.toolId)
  }

  /** The current toolbar state. The same object is returned until something changes. */
  readonly getState = (): ViewState => this.state

  /** Register a listener for toolbar state changes; returns the function that removes it. */
  readonly subscribe = (listener: ViewListener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** This tab's camera. It is never shared with other Participants. */
  getCamera(): CameraState {
    return this.camera.state
  }

  /** Repaint statistics since the last reset. */
  redrawStats(): RedrawStats {
    return this.stats
  }

  resetRedrawStats(): void {
    this.stats = emptyStats()
  }

  /** Repaint the whole canvas on the next frame, instead of only the changed regions. */
  repaintAll(): void {
    this.needsFullPaint = true
    this.scheduleDraw()
  }

  /** Set style properties on the selection as one Commit, and make them the style of new Shapes. */
  applyStyle(props: ShapeProps): void {
    if (this.readOnly) return
    this.newShapeStyle = { ...this.newShapeStyle, ...props }
    if (this.selection.size > 0) this.board.updateShapes(this.selection.list(), props)
    // With nothing selected only the style of new Shapes changed, and no Commit will publish it.
    else this.publish()
  }

  bringToFront(): void {
    if (this.readOnly) return
    this.board.bringToFront(this.selection.list())
  }

  sendToBack(): void {
    if (this.readOnly) return
    this.board.sendToBack(this.selection.list())
  }

  /**
   * Set why this Participant cannot change the Board, or null when it can. While a reason is set
   * only the select tool is active, and every command that would write to the Board is ignored.
   */
  setReadOnlyReason(reason: string | null): void {
    if (reason === this.readOnlyReason) return
    this.readOnlyReason = reason
    if (reason !== null) {
      this.endEditing()
      this.gesture?.cancel()
      this.gesture = null
      this.toolId = 'select'
    }
    this.scheduleDraw()
    this.publish()
  }

  /** True while this Participant may not change the Board. */
  get readOnly(): boolean {
    return this.readOnlyReason !== null
  }

  chooseTool(id: ToolId): void {
    if (id === this.toolId) return
    if (this.readOnly && id !== 'select') return
    this.gesture?.cancel()
    this.gesture = null
    this.presence?.setPreview(null)
    this.toolId = id
    this.scheduleDraw()
    this.publish()
  }

  undo(): void {
    if (this.readOnly) return
    this.board.undo()
  }

  redo(): void {
    if (this.readOnly) return
    this.board.redo()
  }

  /** Delete the selected Shapes as one Commit and clear the selection. */
  deleteSelection(): void {
    if (this.readOnly) return
    const ids = this.selection.list()
    if (ids.length === 0) return
    this.board.deleteShapes(ids)
    this.selection.clear()
  }

  /**
   * Open the text editor on a text or sticky Shape, replacing any editor already open. Ignored for
   * other kinds.
   */
  beginEditing(id: string): void {
    if (this.readOnly) return
    const shape = this.board.getShape(id)
    if (!shape || (shape.kind !== 'text' && shape.kind !== 'sticky')) return
    this.endEditing()
    // The Shape's text is hidden on the canvas while it is edited, so its region is repainted.
    this.changedIds.add(id)
    this.editor = new TextEditor(this.board, id, this, this.canvas.parentElement ?? this.canvas, () => {
      this.editor = null
      // Its text comes back on the canvas once the editor is gone.
      this.changedIds.add(id)
      this.scheduleDraw()
    })
    this.scheduleDraw()
  }

  endEditing(): void {
    this.editor?.close()
  }

  /** A Board-space box in CSS pixels relative to the canvas, through the camera. */
  boardToScreenBox(box: Box): Box {
    return boardBoxToScreen(this.camera.state, box)
  }

  /** CSS pixels per Board unit at the current zoom. */
  screenScale(): number {
    return this.camera.state.zoom
  }

  dispose(): void {
    this.endEditing()
    this.controller.abort()
    this.unsubscribeBoard()
    this.unsubscribeSelection()
    this.unsubscribePresence()
    this.resizeObserver.disconnect()
    this.listeners.clear()
    if (this.frame !== null) cancelAnimationFrame(this.frame)
    this.frame = null
  }

  private onBoardChanged(ids: ReadonlySet<string>): void {
    for (const id of ids) this.changedIds.add(id)
    this.selection.retain((id) => this.board.getShape(id) !== undefined)
    this.scheduleDraw()
    this.publish()
  }

  private snapshot(): ViewState {
    const first = this.selection.list()[0]
    const shape = first === undefined ? undefined : this.board.getShape(first)
    const common = {
      toolId: this.toolId,
      canUndo: this.board.canUndo(),
      canRedo: this.board.canRedo(),
      selectedCount: this.selection.size,
      readOnlyReason: this.readOnlyReason,
    }
    if (shape) {
      return {
        ...common,
        styleTarget: 'selection',
        selectedStyle: styleOf(shape),
        selectedKind: shape.kind,
        selectedFontSize: shape.kind === 'text' || shape.kind === 'sticky' ? shape.fontSize : null,
        selectedStickyColor: shape.kind === 'sticky' ? shape.stickyColor : null,
        selectedArrowheads: shape.kind === 'arrow' ? shape.arrowheads : null,
      }
    }
    const kind = kindDrawnBy(this.toolId)
    if (kind === null) {
      return {
        ...common,
        styleTarget: null,
        selectedStyle: null,
        selectedKind: null,
        selectedFontSize: null,
        selectedStickyColor: null,
        selectedArrowheads: null,
      }
    }
    const chosen = this.newShapeStyle
    return {
      ...common,
      styleTarget: 'tool',
      selectedStyle: {
        strokeColor: chosen.strokeColor ?? DEFAULT_STYLE.strokeColor,
        fillColor: chosen.fillColor ?? DEFAULT_STYLE.fillColor,
        strokeWidth: chosen.strokeWidth ?? DEFAULT_STYLE.strokeWidth,
      },
      selectedKind: kind,
      selectedFontSize: kind === 'text' || kind === 'sticky' ? (chosen.fontSize ?? DEFAULT_FONT_SIZE) : null,
      selectedStickyColor: kind === 'sticky' ? (chosen.stickyColor ?? DEFAULT_STICKY_COLOR) : null,
      selectedArrowheads: this.toolId === 'line' ? null : kind === 'arrow' ? (chosen.arrowheads === 'both' ? 'both' : 'end') : null,
    }
  }

  private publish(): void {
    this.state = this.snapshot()
    for (const listener of this.listeners) listener(this.state)
  }

  private scheduleDraw(): void {
    if (this.frame !== null) return
    this.frame = requestAnimationFrame(() => {
      this.frame = null
      this.draw()
    })
  }

  private draw(): void {
    const started = performance.now()
    const camera = this.camera.state
    const overlay = this.gesture?.overlay ?? EMPTY_OVERLAY
    const base = this.board.getShapes()
    const shapes = overlay.geometry.size === 0 && !overlay.arrowPreview ? base : base.map((shape) => applyOverlay(shape, overlay))

    const dirty = this.updatePaintedBounds(base, overlay)
    const selectedIds = new Set(this.activeTool.showsSelection ? this.selection.list() : [])
    const selected: Shape[] = []
    for (const id of selectedIds) {
      const shape = this.board.getShape(id)
      if (shape) selected.push(applyOverlay(shape, overlay))
    }
    const selectionBounds = selected.length > 0 ? unionBoxes(selected) : null
    const remotes = this.presence?.remotes() ?? []
    const previews = resolveRemotePreviews(remotes, (id) => this.board.getShape(id))
    const scene: Scene = {
      shapes,
      selectedIds,
      selectionBounds,
      outline: overlay.outline,
      draft: overlay.draft ?? null,
      stroke: overlay.stroke ?? null,
      remotes,
      highlightId: overlay.highlightId ?? null,
      arrowDraft: overlay.arrowPreview?.id === null ? overlay.arrowPreview : null,
      editingId: this.editor?.shapeId ?? null,
      previews,
    }
    // The text box follows the camera and the Shape's box, so it is placed on every paint.
    this.editor?.position()
    // The remote overlay is part of the overlay region, so a presence change repaints its old and new places.
    const overlayBox = overlayRegion(scene, selected, remoteOverlayBox(camera, remotes, shapes, previews))
    if (!sameOptionalBox(overlayBox, this.paintedOverlay)) {
      if (this.paintedOverlay) dirty.push(this.paintedOverlay)
      if (overlayBox) dirty.push(overlayBox)
    } else if (this.overlayChanged && overlayBox) {
      dirty.push(overlayBox)
    }
    this.overlayChanged = false

    const plan = this.planPaint(camera, dirty)
    let shapesDrawn = 0
    if (plan.kind !== 'skip') {
      shapesDrawn = this.renderer.draw(scene, { camera, clip: plan.kind === 'region' ? plan.clip : null })
    }

    this.paintedOverlay = overlayBox
    this.paintedCamera = camera
    this.overlayIds = overlayIdsOf(overlay)
    this.changedIds = new Set()
    this.needsFullPaint = false
    if (plan.kind !== 'skip') this.recordPaint(started, plan.kind === 'full', shapesDrawn)
  }

  /**
   * Bring the painted bounds up to date for the Shapes that may have changed, and return the
   * old and new boxes of those that did. The first paint looks at every Shape.
   */
  private updatePaintedBounds(base: readonly Shape[], overlay: Overlay): Box[] {
    const touched = new Set<string>(this.changedIds)
    for (const id of overlayIdsOf(overlay)) touched.add(id)
    for (const id of this.overlayIds) touched.add(id)
    if (!this.primed) {
      for (const shape of base) touched.add(shape.id)
      this.primed = true
    }
    const dirty: Box[] = []
    for (const id of touched) {
      const shape = this.board.getShape(id)
      const after = shape ? paintedBounds(applyOverlay(shape, overlay)) : undefined
      const before = this.paintedBounds.get(id)
      if (before && after && sameBox(before, after) && !this.changedIds.has(id)) continue
      if (before) dirty.push(before)
      if (after) {
        dirty.push(after)
        this.paintedBounds.set(id, after)
      } else {
        this.paintedBounds.delete(id)
      }
    }
    return dirty
  }

  /**
   * Decide what to repaint: nothing, everything, or one rectangle around the dirty boxes. The
   * dirty boxes are the old and new painted bounds of every changed Shape and the old and new
   * overlay. Camera changes and resizes repaint everything.
   */
  private planPaint(camera: CameraState, dirty: Box[]): Paint {
    if (this.needsFullPaint || !sameCamera(camera, this.paintedCamera)) return FULL
    if (dirty.length === 0) return SKIP

    const canvasWidth = this.canvas.clientWidth
    const canvasHeight = this.canvas.clientHeight
    const screen = boardBoxToScreen(camera, unionBoxes(dirty))
    const clip = intersectViewport(inflate(screen, REPAINT_PADDING_PX), canvasWidth, canvasHeight)
    if (!clip) return SKIP
    if (clip.width * clip.height > FULL_REPAINT_SHARE * canvasWidth * canvasHeight) return FULL
    return { kind: 'region', clip }
  }

  private recordPaint(started: number, full: boolean, shapesDrawn: number): void {
    const ms = performance.now() - started
    const stats = this.stats
    this.stats = {
      paints: stats.paints + 1,
      fullPaints: stats.fullPaints + (full ? 1 : 0),
      totalMs: stats.totalMs + ms,
      maxMs: Math.max(stats.maxMs, ms),
      lastMs: ms,
      lastFull: full,
      lastShapesDrawn: shapesDrawn,
    }
  }

  /** Canvas-relative CSS pixels of a pointer or wheel event. */
  private pointAt(event: MouseEvent): Point {
    const rect = this.canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  /**
   * A pointer sample for tools: the position in Board coordinates, with pen pressure. Only a pen
   * reports real pressure; mouse and touch use a constant, and the stroke code simulates it.
   */
  private sampleOf(event: PointerEvent): PointerSample {
    const board = screenToBoard(this.camera.state, this.pointAt(event))
    const pressure = event.pointerType === 'pen' ? event.pressure : MOUSE_PRESSURE
    return { x: board.x, y: board.y, pressure }
  }

  /**
   * Publish what the gesture in progress is showing, so other Participants see it before release.
   * Presence throttles and heartbeats it; a gesture that shows nothing to others publishes nothing.
   */
  private publishPreview(): void {
    if (!this.gesture) return
    this.presence?.setPreview(bodyOfGesture(this.gesture.overlay))
  }

  private context(): ToolContext {
    return {
      board: this.board,
      selection: this.selection,
      newShapeStyle: this.newShapeStyle,
      edit: (id) => this.beginEditing(id),
      unitsPerPixel: this.camera.unitsPerPixel,
      readOnly: this.readOnly,
    }
  }

  /** With the select tool, double-clicking a text or sticky Shape opens its editor. */
  private readonly onDoubleClick = (event: MouseEvent): void => {
    if (this.toolId !== 'select') return
    const hit = this.board.shapesAtPoint(screenToBoard(this.camera.state, this.pointAt(event)))[0]
    if (hit) this.beginEditing(hit.id)
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.pointers.has(event.pointerId)) return
    if (event.button !== 0 && event.button !== 1) return
    this.endEditing()
    const point = this.pointAt(event)
    this.pointers.set(event.pointerId, point)
    this.canvas.setPointerCapture(event.pointerId)

    if (this.pointers.size >= 2) {
      this.beginPinch()
      return
    }
    if (this.mode.kind !== 'idle') return
    if (event.button === 1 || this.spaceHeld) {
      this.mode = { kind: 'pan', pointerId: event.pointerId }
      this.canvas.style.cursor = 'grabbing'
      return
    }
    const modifiers: Modifiers = { shift: event.shiftKey }
    this.mode = { kind: 'tool', pointerId: event.pointerId }
    this.gesture = this.activeTool.start(this.context(), this.sampleOf(event), modifiers)
    this.publishPreview()
    this.scheduleDraw()
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    // Presence is in Board coordinates, so it is the same point the tools receive.
    this.presence?.setCursor(this.sampleOf(event))
    const previous = this.pointers.get(event.pointerId)
    if (!previous) return
    const point = this.pointAt(event)
    this.pointers.set(event.pointerId, point)
    const mode = this.mode
    if (mode.kind === 'pinch') {
      if (this.pointers.size >= 2) this.updatePinch()
    } else if (mode.kind === 'pan') {
      if (mode.pointerId !== event.pointerId) return
      this.camera.panBy(point.x - previous.x, point.y - previous.y)
      this.scheduleDraw()
    } else if (mode.kind === 'tool') {
      if (mode.pointerId !== event.pointerId) return
      // Coalesced events are the intermediate samples the browser merged into this move.
      const samples = event.getCoalescedEvents?.() ?? []
      if (this.gesture) {
        if (samples.length > 0) for (const sample of samples) this.gesture.move(this.sampleOf(sample))
        else this.gesture.move(this.sampleOf(event))
        this.overlayChanged = true
      }
      this.publishPreview()
      this.scheduleDraw()
    }
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    this.endPointer(event, false)
  }

  private readonly onPointerLeave = (): void => {
    this.presence?.setCursor(null)
  }

  private readonly onPointerCancel = (event: PointerEvent): void => {
    this.endPointer(event, true)
  }

  private endPointer(event: PointerEvent, cancelled: boolean): void {
    if (!this.pointers.has(event.pointerId)) return
    this.pointers.delete(event.pointerId)
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId)

    const mode = this.mode
    if (mode.kind === 'tool' && mode.pointerId === event.pointerId) {
      const gesture = this.gesture
      this.gesture = null
      this.mode = { kind: 'idle' }
      if (cancelled) gesture?.cancel()
      else gesture?.release(this.sampleOf(event))
      // The Commit (if any) is already written; the Preview is cleared in the same moment.
      this.presence?.setPreview(null)
      this.scheduleDraw()
      this.publish()
    } else if (mode.kind === 'pan' && mode.pointerId === event.pointerId) {
      this.mode = { kind: 'idle' }
      this.updateCursor()
    }
    // A pinch lasts until every pointer has lifted, so the remaining finger draws nothing.
    if (this.pointers.size === 0) {
      this.mode = { kind: 'idle' }
      this.updateCursor()
    }
  }

  /** Two pointers down: cancel a tool gesture without a Commit and pinch from here on. */
  private beginPinch(): void {
    if (this.mode.kind === 'tool') {
      this.gesture?.cancel()
      this.gesture = null
      this.presence?.setPreview(null)
      this.scheduleDraw()
    }
    const [first, second] = [...this.pointers.values()]
    const startDistance = distance(first, second)
    this.mode = {
      kind: 'pinch',
      startZoom: this.camera.state.zoom,
      startDistance,
      anchor: screenToBoard(this.camera.state, midpoint(first, second)),
    }
  }

  private updatePinch(): void {
    const mode = this.mode
    if (mode.kind !== 'pinch') return
    const [first, second] = [...this.pointers.values()]
    const mid = midpoint(first, second)
    const ratio = mode.startDistance > 0 ? distance(first, second) / mode.startDistance : 1
    const zoom = clampZoom(mode.startZoom * ratio)
    this.camera.set({ x: mode.anchor.x - mid.x / zoom, y: mode.anchor.y - mid.y / zoom, zoom })
    this.scheduleDraw()
  }

  /**
   * Wheel: Ctrl (or a trackpad pinch) zooms about the cursor; a plain wheel pans. This keeps the
   * page from scrolling underneath the Board.
   */
  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    const scale = wheelUnitsToPixels(event.deltaMode, this.canvas.clientHeight)
    if (event.ctrlKey) {
      const zoom = this.camera.state.zoom * Math.exp(-event.deltaY * scale * WHEEL_ZOOM_RATE)
      this.camera.zoomAt(this.pointAt(event), zoom)
    } else {
      this.camera.panBy(-event.deltaX * scale, -event.deltaY * scale)
    }
    this.scheduleDraw()
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Space' || isTyping(event.target)) return
    event.preventDefault()
    if (event.repeat) return
    this.spaceHeld = true
    this.updateCursor()
  }

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code !== 'Space') return
    this.spaceHeld = false
    this.updateCursor()
  }

  private readonly onBlur = (): void => {
    this.spaceHeld = false
    this.updateCursor()
  }

  private updateCursor(): void {
    if (this.mode.kind === 'pan') this.canvas.style.cursor = 'grabbing'
    else this.canvas.style.cursor = this.spaceHeld ? 'grab' : ''
  }
}

/** The kind of Shape a tool draws, or null for the select tool. A line is an arrow without heads. */
function kindDrawnBy(toolId: ToolId): ShapeKind | null {
  if (toolId === 'select') return null
  if (toolId === 'line') return 'arrow'
  return toolId
}

function styleOf(shape: Shape): Style {
  return { strokeColor: shape.strokeColor, fillColor: shape.fillColor, strokeWidth: shape.strokeWidth }
}

/** The Shape as it is drawn during a gesture: its Board geometry, or the gesture's local geometry. */
function applyOverlay(shape: Shape, overlay: Overlay): Shape {
  if (shape.kind === 'arrow') {
    const preview = overlay.arrowPreview
    if (preview && preview.id === shape.id) return arrowWithEnds(shape, preview.start, preview.end)
    const box = overlay.geometry.get(shape.id)
    return box ? arrowWithEnds(shape, mapPoint(shape.start, shape, box), mapPoint(shape.end, shape, box)) : shape
  }
  const box = overlay.geometry.get(shape.id)
  return box ? { ...shape, ...box } : shape
}

/** IDs whose painted box a gesture's overlay can change: moved or previewed Shapes. */
function overlayIdsOf(overlay: Overlay): Set<string> {
  const ids = new Set(overlay.geometry.keys())
  if (overlay.arrowPreview?.id) ids.add(overlay.arrowPreview.id)
  return ids
}

/** The union of everything the overlay paints: selection outline and handles, gesture outline. */
function overlayRegion(scene: Scene, selected: readonly Shape[], remote: Box | null): Box | null {
  const parts: Box[] = []
  if (scene.selectionBounds) parts.push(scene.selectionBounds)
  if (scene.outline) parts.push(scene.outline)
  if (scene.draft) parts.push(paintedBounds(scene.draft))
  if (remote) parts.push(remote)
  for (const shape of selected) parts.push(paintedBounds(shape))
  if (scene.stroke) {
    const bounds = draftBounds(scene.stroke)
    if (bounds) parts.push(bounds)
  }
  if (scene.highlightId) {
    const target = scene.shapes.find((shape) => shape.id === scene.highlightId)
    if (target) parts.push(paintedBounds(target))
  }
  if (scene.arrowDraft) {
    parts.push(inflate(boxOfPoints([scene.arrowDraft.start, scene.arrowDraft.end]), ARROW_DRAFT_SLACK))
  }
  return parts.length > 0 ? unionBoxes(parts) : null
}

function sameBox(a: Box, b: Box): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

function sameOptionalBox(a: Box | null, b: Box | null): boolean {
  if (a === null || b === null) return a === b
  return sameBox(a, b)
}

/** The part of a screen rectangle inside the canvas, or null when there is none. */
function intersectViewport(box: Box, width: number, height: number): Box | null {
  const left = Math.max(0, box.x)
  const top = Math.max(0, box.y)
  const right = Math.min(width, box.x + box.width)
  const bottom = Math.min(height, box.y + box.height)
  if (right <= left || bottom <= top) return null
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function wheelUnitsToPixels(deltaMode: number, pageHeight: number): number {
  if (deltaMode === 1) return WHEEL_LINE_PX
  if (deltaMode === 2) return pageHeight
  return 1
}

function preventMiddleButtonScroll(event: MouseEvent): void {
  if (event.button === 1) event.preventDefault()
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

function emptyStats(): RedrawStats {
  return { paints: 0, fullPaints: 0, totalMs: 0, maxMs: 0, lastMs: 0, lastFull: false, lastShapesDrawn: 0 }
}
