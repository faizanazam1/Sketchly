import type { BoardModel } from '../board/BoardModel'
import { unionBoxes } from '../board/geometry'
import type { ArrowShape, Point, Shape, Style } from '../board/types'
import { boxOfPoints, mapPoint } from '../board/arrows'
import { DEFAULT_TOOL, findTool, type ToolId } from '../tools/registry'
import { Selection } from '../tools/selection'
import {
  EMPTY_OVERLAY,
  type Gesture,
  type Overlay,
  type Modifiers,
  type PointerSample,
  type ToolContext,
  type ToolDefinition,
} from '../tools/types'
import { Renderer, type Scene } from './Renderer'

/** What the toolbar shows. Replaced (not mutated) on every change. */
export interface ViewState {
  readonly toolId: ToolId
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly selectedCount: number
  /** Style of the first selected Shape, or null when nothing is selected. */
  readonly selectedStyle: Style | null
}

type ViewListener = (state: ViewState) => void

/**
 * Wires one canvas to one Board model. It redraws on change notifications, routes pointer events
 * to the active tool's gesture, and exposes the editing commands the toolbar needs. The camera is
 * identity (no zoom or pan yet). Selection is local UI state, held here, not in the Board.
 */
export class BoardView {
  readonly selection = new Selection()

  private readonly renderer: Renderer
  private readonly controller = new AbortController()
  private readonly unsubscribeBoard: () => void
  private readonly unsubscribeSelection: () => void
  private readonly resizeObserver: ResizeObserver
  private readonly listeners = new Set<ViewListener>()
  private frame: number | null = null
  private toolId: ToolId = DEFAULT_TOOL
  private gesture: Gesture | null = null
  private state: ViewState
  /** The last style chosen in the Style panel; applied to new Shapes. Empty means Board defaults. */
  private newShapeStyle: Partial<Style> = {}

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly board: BoardModel,
  ) {
    this.renderer = new Renderer(canvas)
    this.renderer.resize()
    this.state = this.snapshot()
    this.unsubscribeBoard = board.subscribe(() => this.onBoardChanged())
    this.unsubscribeSelection = this.selection.subscribe(() => this.publish())
    const signal = this.controller.signal
    canvas.addEventListener('pointerdown', this.onPointerDown, { signal })
    canvas.addEventListener('pointermove', this.onPointerMove, { signal })
    canvas.addEventListener('pointerup', this.onPointerUp, { signal })
    canvas.addEventListener('pointercancel', this.onPointerCancel, { signal })
    this.resizeObserver = new ResizeObserver(() => {
      this.renderer.resize()
      this.scheduleDraw()
    })
    this.resizeObserver.observe(canvas)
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

  chooseTool(id: ToolId): void {
    if (id === this.toolId) return
    this.gesture?.cancel()
    this.gesture = null
    this.toolId = id
    this.scheduleDraw()
    this.publish()
  }

  /** Set style properties on the selection as one Commit, and make them the style of new Shapes. */
  applyStyle(props: Partial<Style>): void {
    this.newShapeStyle = { ...this.newShapeStyle, ...props }
    this.board.updateShapes(this.selection.list(), props)
  }

  bringToFront(): void {
    this.board.bringToFront(this.selection.list())
  }

  sendToBack(): void {
    this.board.sendToBack(this.selection.list())
  }

  undo(): void {
    this.board.undo()
  }

  redo(): void {
    this.board.redo()
  }

  /** Delete the selected Shapes as one Commit and clear the selection. */
  deleteSelection(): void {
    const ids = this.selection.list()
    if (ids.length === 0) return
    this.board.deleteShapes(ids)
    this.selection.clear()
  }

  dispose(): void {
    this.controller.abort()
    this.unsubscribeBoard()
    this.unsubscribeSelection()
    this.resizeObserver.disconnect()
    this.listeners.clear()
    if (this.frame !== null) cancelAnimationFrame(this.frame)
    this.frame = null
  }

  private onBoardChanged(): void {
    this.selection.retain((id) => this.board.getShape(id) !== undefined)
    this.scheduleDraw()
    this.publish()
  }

  private snapshot(): ViewState {
    const first = this.selection.list()[0]
    const shape = first === undefined ? undefined : this.board.getShape(first)
    return {
      toolId: this.toolId,
      canUndo: this.board.canUndo(),
      canRedo: this.board.canRedo(),
      selectedCount: this.selection.size,
      selectedStyle: shape ? styleOf(shape) : null,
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
    const overlay = this.gesture?.overlay ?? EMPTY_OVERLAY
    const shapes = this.board.getShapes().map((shape) => applyOverlay(shape, overlay))
    const showsSelection = this.activeTool.showsSelection
    const selectedIds = new Set(showsSelection ? this.selection.list() : [])
    const selected = shapes.filter((shape) => selectedIds.has(shape.id))
    const scene: Scene = {
      shapes,
      selectedIds,
      selectionBounds: selected.length > 0 ? unionBoxes(selected) : null,
      outline: overlay.outline,
      stroke: overlay.stroke ?? null,
      highlightId: overlay.highlightId ?? null,
      arrowDraft: overlay.arrowPreview?.id === null ? overlay.arrowPreview : null,
    }
    this.renderer.draw(scene)
  }

  private sampleOf(event: PointerEvent): PointerSample {
    const rect = this.canvas.getBoundingClientRect()
    // Only pen reports real pressure. Mouse and touch use a constant, and the stroke code simulates pressure.
    const pressure = event.pointerType === 'pen' ? event.pressure : MOUSE_PRESSURE
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, pressure }
  }

  private context(): ToolContext {
    return { board: this.board, selection: this.selection, newShapeStyle: this.newShapeStyle }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    this.canvas.setPointerCapture(event.pointerId)
    const modifiers: Modifiers = { shift: event.shiftKey }
    this.gesture = this.activeTool.start(this.context(), this.sampleOf(event), modifiers)
    this.scheduleDraw()
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.canvas.hasPointerCapture(event.pointerId)) return
    const gesture = this.gesture
    if (gesture) {
      // Coalesced events are the intermediate samples the browser merged into this move.
      const samples = event.getCoalescedEvents?.() ?? []
      if (samples.length > 0) for (const sample of samples) gesture.move(this.sampleOf(sample))
      else gesture.move(this.sampleOf(event))
    }
    this.scheduleDraw()
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (!this.canvas.hasPointerCapture(event.pointerId)) return
    this.canvas.releasePointerCapture(event.pointerId)
    const gesture = this.gesture
    this.gesture = null
    gesture?.release(this.sampleOf(event))
    this.scheduleDraw()
    this.publish()
  }

  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId)
    }
    this.gesture?.cancel()
    this.gesture = null
    this.scheduleDraw()
  }
}

/** Pressure reported for mouse and touch, which have none. */
const MOUSE_PRESSURE = 0.5

function styleOf(shape: Shape): Style {
  return { strokeColor: shape.strokeColor, fillColor: shape.fillColor, strokeWidth: shape.strokeWidth }
}

/** The Shape as it is drawn during a gesture: its Board geometry, or the gesture's local geometry. */
function applyOverlay(shape: Shape, overlay: Overlay): Shape {
  if (shape.kind === 'arrow') {
    const preview = overlay.arrowPreview
    if (preview && preview.id === shape.id) return withEnds(shape, preview.start, preview.end)
    const box = overlay.geometry.get(shape.id)
    return box ? withEnds(shape, mapPoint(shape.start, shape, box), mapPoint(shape.end, shape, box)) : shape
  }
  const box = overlay.geometry.get(shape.id)
  return box ? { ...shape, ...box } : shape
}

/** An arrow drawn between the given points. Attachment is not previewed. */
function withEnds(shape: ArrowShape, start: Point, end: Point): ArrowShape {
  return {
    ...shape,
    ...boxOfPoints([start, end]),
    start: { x: start.x, y: start.y, attached: false },
    end: { x: end.x, y: end.y, attached: false },
  }
}
