import type { BoardModel } from '../board/BoardModel'
import type { Box, Point } from '../board/types'
import type { Selection } from './selection'

/** What a tool may use: the Board (for queries and Commits) and the local selection. */
export interface ToolContext {
  readonly board: BoardModel
  readonly selection: Selection
  /**
   * Board units per CSS pixel at the current zoom. Tools multiply screen-sized tolerances
   * (handle reach, hit tolerance) by it, so they stay the same size on screen.
   */
  readonly unitsPerPixel: number
}

export interface Modifiers {
  readonly shift: boolean
}

/**
 * Local, uncommitted geometry shown while a gesture is in progress. Shapes listed in
 * `geometry` are drawn there instead of at their Board geometry.
 */
export interface Overlay {
  readonly geometry: ReadonlyMap<string, Box>
  /** A dashed outline: a rectangle Preview or a selection box. */
  readonly outline: Box | null
}

export const EMPTY_OVERLAY: Overlay = { geometry: new Map(), outline: null }

/**
 * One pointer gesture. Nothing is written to the Board until `release`, which makes at most
 * one Commit. `cancel` drops the gesture without committing.
 */
export interface Gesture {
  move(point: Point): void
  release(point: Point): void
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
  start(context: ToolContext, point: Point, modifiers: Modifiers): Gesture | null
}
