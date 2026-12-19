import type { BoardModel } from '../board/BoardModel'
import type { Arrowheads, Box, FreehandPoint, GeoShape, Point, ShapeProps } from '../board/types'
import type { Selection } from './selection'

/** What a tool may use: the Board (for queries and Commits) and the local selection. */
export interface ToolContext {
  readonly board: BoardModel
  readonly selection: Selection
  /** Style for new Shapes: the last style chosen in the Style panel. Empty means Board defaults. */
  readonly newShapeStyle: ShapeProps
  /** Open the text editor on a text or sticky Shape (used right after placing one). */
  readonly edit: (id: string) => void
  /**
   * Board units per CSS pixel at the current zoom. Tools multiply screen-sized tolerances
   * (handle reach, hit tolerance) by it, so they stay the same size on screen.
   */
  readonly unitsPerPixel: number
  /**
   * True when this Participant may not change the Board (a Viewer, or a Board that is locked or
   * over its size limit). Tools then only select; they never start a gesture that writes.
   */
  readonly readOnly: boolean
}

export interface Modifiers {
  readonly shift: boolean
}

/** A pointer position in Board coordinates, with pen pressure (0..1). Mouse and touch report 0.5. */
export interface PointerSample extends Point {
  readonly pressure: number
}

/** A stroke being drawn, in Board coordinates (absolute points). Local only; never written. */
export interface StrokeDraft {
  readonly points: readonly FreehandPoint[]
  readonly strokeColor: string
  readonly strokeWidth: number
}

/**
 * Local, uncommitted geometry shown while a gesture is in progress. Shapes listed in
 * `geometry` are drawn there instead of at their Board geometry.
 */
export interface Overlay {
  readonly geometry: ReadonlyMap<string, Box>
  /** A dashed outline: the marquee of a box selection. */
  readonly outline: Box | null
  /** A geometric Shape being drawn, painted as it will look once committed. */
  readonly draft?: GeoShape
  /** A freehand stroke still being drawn. */
  readonly stroke?: StrokeDraft
  /** A Shape to highlight as the target an arrow end would attach to. */
  readonly highlightId?: string
  /**
   * Arrow ends being previewed. `id` null is an arrow being drawn (shown on top); otherwise it is
   * the drawn ends of the existing arrow with that ID, replacing its own.
   */
  readonly arrowPreview?: ArrowPreview
}

export interface ArrowPreview {
  readonly id: string | null
  readonly start: Point
  readonly end: Point
  /** How an arrow being drawn looks: the style it will be committed with. */
  readonly style?: ArrowDraftStyle
}

export interface ArrowDraftStyle {
  readonly strokeColor: string
  readonly strokeWidth: number
  readonly arrowheads: Arrowheads
}

export const EMPTY_OVERLAY: Overlay = { geometry: new Map(), outline: null }

/**
 * One pointer gesture. Nothing is written to the Board until `release`, which makes at most
 * one Commit. `cancel` drops the gesture without committing.
 */
export interface Gesture {
  move(point: PointerSample): void
  release(point: PointerSample): void
  cancel(): void
  readonly overlay: Overlay
}

/**
 * A tool is one entry in the registry in `registry.ts`. `start` returns a gesture for a press,
 * or null if the press does nothing.
 */
export interface ToolDefinition<Id extends string = string> {
  readonly id: Id
  readonly label: string
  /** Keyboard key (lower case) that activates the tool. */
  readonly shortcut: string
  /** Whether the tool shows the selection outline and resize handles. */
  readonly showsSelection: boolean
  start(context: ToolContext, point: PointerSample, modifiers: Modifiers): Gesture | null
}
