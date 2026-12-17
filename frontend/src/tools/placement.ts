import type { Box, Point, ShapeInput } from '../board/types'
import { EMPTY_OVERLAY, type Gesture, type Overlay, type ToolContext, type ToolDefinition } from './types'

/**
 * A press places one Shape of a fixed size with its top-left corner at the press point. Release
 * commits it, selects it and opens its text editor at once. A dashed outline previews its box.
 */
class PlacementGesture implements Gesture {
  private readonly box: Box

  constructor(
    private readonly context: ToolContext,
    origin: Point,
    size: { width: number; height: number },
    private readonly input: (box: Box) => ShapeInput,
  ) {
    this.box = { x: origin.x, y: origin.y, width: size.width, height: size.height }
  }

  move(): void {
    // The Shape keeps its fixed size while the pointer moves.
  }

  release(): void {
    const id = this.context.board.createShape(this.input(this.box))
    this.context.selection.set([id])
    this.context.edit(id)
  }

  cancel(): void {
    // Nothing was written, so there is nothing to undo.
  }

  get overlay(): Overlay {
    return { ...EMPTY_OVERLAY, outline: this.box }
  }
}

/** A tool that places one fixed-size Shape per press. `input` builds the Shape from its box. */
export function placementTool<Id extends string>(options: {
  id: Id
  label: string
  shortcut: string
  size: { width: number; height: number }
  input: (box: Box, context: ToolContext) => ShapeInput
}): ToolDefinition<Id> {
  return {
    id: options.id,
    label: options.label,
    shortcut: options.shortcut,
    showsSelection: false,
    start: (context, point) =>
      new PlacementGesture(context, point, options.size, (box) => options.input(box, context)),
  }
}
