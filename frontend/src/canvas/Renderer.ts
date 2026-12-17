import { DEFAULT_STYLE } from '../board/BoardModel'
import { freehandBoardPoints, strokeSize } from '../board/freehand'
import { boxesOverlap, inflate, unionBoxes } from '../board/geometry'
import type { ArrowShape, Box, FreehandPoint, FreehandShape, Point, Shape, StickyShape, TextShape } from '../board/types'
import type { StrokeDraft } from '../tools/types'
import { type CameraState, boardToScreen, screenBoxToBoard } from './Camera'
import { HANDLE_SIZE, handlePoints } from './handles'
import { lineHeightOf, TEXT_PADDING, textHeightUpperBound, wrapText } from './textLayout'
import { strokePath } from './strokes'

/** One other Participant as the renderer draws them. Cursor and selection are in Board space. */
export interface RemoteView {
  readonly name: string
  readonly colour: string
  readonly cursor: { readonly x: number; readonly y: number } | null
  readonly selection: readonly string[]
}

/** Pointer arrow in CSS pixels, tip at the origin. Cursors keep this size at every zoom. */
const CURSOR_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0, 16],
  [4, 12.5],
  [7, 19],
  [9, 18],
  [6, 11.5],
  [11, 11.5],
]
/** Label height and an upper bound on its width per character, in CSS pixels. */
const LABEL_HEIGHT_PX = 18
const LABEL_CHAR_PX = 10
const LABEL_PADDING_PX = 14
/** Dashed selection outline of another Participant: how far it sits outside the Shape's box, in CSS pixels. */
const REMOTE_SELECTION_PADDING_PX = 5

/**
 * Screen rectangle (CSS pixels) a remote cursor can paint: the arrow plus its label, bounded
 * from above so a repaint never misses part of it.
 */
export function remoteCursorScreenBox(screen: { readonly x: number; readonly y: number }, name: string): Box {
  return {
    x: screen.x - 2,
    y: screen.y - 2,
    width: 14 + LABEL_PADDING_PX + name.length * LABEL_CHAR_PX,
    height: 16 + LABEL_HEIGHT_PX + 6,
  }
}

/**
 * Board-space rectangle covering everything the remote Participants paint: their cursors and
 * the outlines of their selections. BoardView compares it with the previous frame to find the
 * regions to repaint. Null when no remote paints anything.
 */
export function remoteOverlayBox(camera: CameraState, remotes: readonly RemoteView[], shapes: readonly Shape[]): Box | null {
  const parts: Box[] = []
  const unit = 1 / camera.zoom
  for (const remote of remotes) {
    if (remote.cursor) {
      parts.push(screenBoxToBoard(camera, remoteCursorScreenBox(boardToScreen(camera, remote.cursor), remote.name)))
    }
    if (remote.selection.length === 0) continue
    const selected = new Set(remote.selection)
    for (const shape of shapes) {
      if (selected.has(shape.id)) parts.push(inflate(paintedBounds(shape), REMOTE_SELECTION_PADDING_PX * unit))
    }
  }
  return parts.length > 0 ? unionBoxes(parts) : null
}

/** Everything the renderer draws for one frame. The renderer holds no state of its own. */
export interface Scene {
  readonly shapes: readonly Shape[]
  readonly selectedIds: ReadonlySet<string>
  /** Bounding box of the selection, drawn with resize handles. Null when no selection is shown. */
  readonly selectionBounds: Box | null
  /** A dashed outline: a rectangle Preview or a selection box. */
  readonly outline: Box | null
  /** A freehand stroke still being drawn. */
  readonly stroke?: StrokeDraft | null
  /** Other Participants: their cursors and selections. */
  readonly remotes?: readonly RemoteView[]
  /** The Shape an arrow end would attach to, drawn with a highlight. */
  readonly highlightId?: string | null
  /** An arrow being drawn, not yet a Shape. */
  readonly arrowDraft?: { readonly start: Point; readonly end: Point } | null
  /** The text or sticky Shape being edited in the HTML text box. Its text is not drawn here. */
  readonly editingId?: string | null
}

/** Where the scene is painted: the camera, and the screen rectangle (CSS pixels) to repaint. */
export interface PaintView {
  readonly camera: CameraState
  /** Null repaints the whole canvas. Otherwise only this rectangle is cleared and repainted. */
  readonly clip: Box | null
}

const SELECTION_COLOR = '#4a7bd0'
/** Gap between a selected Shape and its outline, in CSS pixels. */
const SELECTION_PADDING = 3
/** Gap between a highlighted attach target and its outline, in CSS pixels. */
const HIGHLIGHT_PADDING = 6
/**
 * Extra CSS pixels added when choosing which Shapes to draw, so that anti-aliasing that spills
 * a little past a Shape's painted bounds is still drawn inside a repaint rectangle.
 */
const CULL_SLACK_PX = 2

/**
 * The box a Shape paints into, in Board units. Used for culling and for change detection.
 * Rectangles and ellipses are stroked on their outline, so they reach half a stroke width past
 * their box. A freehand stroke's outline reaches up to a full stroke size past its points, so
 * it is padded by that (its box is the extent of its points).
 */
export function paintedBounds(shape: Shape): Box {
  if (shape.kind === 'freehand') return inflate(shape, strokeSize(shape.strokeWidth))
  if (shape.kind === 'arrow') return inflate(shape, arrowHeadSize(shape.strokeWidth) + shape.strokeWidth / 2)
  if (shape.kind === 'text' || shape.kind === 'sticky') {
    // Text wraps and can run past the box's height, so the bounds take the text's upper bound.
    const height = Math.max(shape.height, textHeightUpperBound(shape.text, shape.width, shape.fontSize))
    return inflate({ x: shape.x, y: shape.y, width: shape.width, height }, 1)
  }
  const half = shape.strokeWidth / 2
  return {
    x: shape.x - half,
    y: shape.y - half,
    width: shape.width + shape.strokeWidth,
    height: shape.height + shape.strokeWidth,
  }
}

/** Length of an arrowhead along the line, in Board units. The head scales with the arrow's stroke width. */
export function arrowHeadSize(strokeWidth: number): number {
  return 8 + strokeWidth * 2
}

/** The painted bounds of a stroke still being drawn, from its points in Board coordinates. */
export function draftBounds(stroke: StrokeDraft): Box | null {
  const points = stroke.points
  if (points.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return inflate({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, strokeSize(stroke.strokeWidth))
}

/**
 * Draws Shapes, the selection and an optional dashed outline on a Canvas 2D context.
 * Shapes are drawn in Board coordinates under a camera transform. Overlays are sized in CSS
 * pixels: their line widths, paddings and handles are divided by the zoom.
 */
export class Renderer {
  private readonly context: CanvasRenderingContext2D
  private ratio = 1

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D is not available')
    this.context = context
  }

  /** Size the backing store to the element's CSS size, scaled for the device pixel ratio. */
  resize(): void {
    this.ratio = window.devicePixelRatio || 1
    this.canvas.width = Math.round(this.canvas.clientWidth * this.ratio)
    this.canvas.height = Math.round(this.canvas.clientHeight * this.ratio)
  }

  /**
   * Paint the scene. Only the clip rectangle is cleared and repainted, and only Shapes that
   * intersect it are drawn. Returns the number of Shapes drawn.
   */
  draw(scene: Scene, view: PaintView): number {
    const ctx = this.context
    const { camera, clip } = view
    const zoom = camera.zoom
    const ratio = this.ratio
    const viewport = { x: 0, y: 0, width: this.canvas.clientWidth, height: this.canvas.clientHeight }
    const area = clip ? snapToDevicePixels(clip, ratio) : viewport

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(area.x, area.y, area.width, area.height)
    ctx.clip()
    ctx.clearRect(area.x, area.y, area.width, area.height)
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, -camera.x * zoom * ratio, -camera.y * zoom * ratio)

    const unit = 1 / zoom
    const region = inflate(screenBoxToBoard(camera, area), CULL_SLACK_PX * unit)
    let drawn = 0
    for (const shape of scene.shapes) {
      if (!boxesOverlap(paintedBounds(shape), region)) continue
      drawn += 1
      this.drawShape(shape, scene.editingId ?? null)
    }
    if (scene.stroke) {
      const bounds = draftBounds(scene.stroke)
      if (bounds && boxesOverlap(bounds, region)) {
        this.fillStroke(scene.stroke.points, scene.stroke.strokeColor, scene.stroke.strokeWidth, false)
      }
    }
    for (const shape of scene.shapes) {
      if (scene.selectedIds.has(shape.id) && boxesOverlap(paintedBounds(shape), region)) {
        this.drawSelectedOutline(shape, unit)
      }
      if (shape.kind === 'arrow' && scene.selectedIds.has(shape.id)) this.drawArrowEndHandles(shape, unit)
    }
    if (scene.selectionBounds && boxesOverlap(scene.selectionBounds, region)) {
      this.drawHandles(scene.selectionBounds, unit)
    }
    if (scene.highlightId) {
      const target = scene.shapes.find((shape) => shape.id === scene.highlightId)
      if (target) this.drawHighlight(target, unit)
    }
    if (scene.arrowDraft) {
      this.drawArrow(scene.arrowDraft.start, scene.arrowDraft.end, DEFAULT_STYLE.strokeColor, DEFAULT_STYLE.strokeWidth)
    }
    if (scene.outline && boxesOverlap(scene.outline, region)) this.drawDashed(scene.outline, unit)
    // Remote presence last, so it sits above the local overlays. Cursors are drawn in screen space.
    const remotes = scene.remotes ?? []
    for (const remote of remotes) this.drawRemoteSelection(remote, scene.shapes, unit, region)
    for (const remote of remotes) this.drawRemoteCursor(remote, camera, area, ratio)
    ctx.restore()
    return drawn
  }

  /** Another Participant's selection: dashed outlines in their colour, in Board units. */
  private drawRemoteSelection(remote: RemoteView, shapes: readonly Shape[], unit: number, region: Box): void {
    if (remote.selection.length === 0) return
    const ctx = this.context
    const selected = new Set(remote.selection)
    ctx.save()
    ctx.setLineDash([4 * unit, 3 * unit])
    ctx.strokeStyle = remote.colour
    ctx.lineWidth = 1.5 * unit
    const pad = REMOTE_SELECTION_PADDING_PX * unit
    for (const shape of shapes) {
      if (!selected.has(shape.id) || !boxesOverlap(paintedBounds(shape), region)) continue
      ctx.strokeRect(
        shape.x - pad,
        shape.y - pad,
        shape.width + pad * 2,
        shape.height + pad * 2,
      )
    }
    ctx.restore()
  }

  /** A pointer arrow at the remote cursor with the Participant's name beside it, at constant screen size. */
  private drawRemoteCursor(remote: RemoteView, camera: CameraState, area: Box, ratio: number): void {
    if (remote.cursor === null) return
    const screen = boardToScreen(camera, remote.cursor)
    if (!boxesOverlap(remoteCursorScreenBox(screen, remote.name), area)) return
    const ctx = this.context
    ctx.save()
    ctx.setTransform(ratio, 0, 0, ratio, screen.x * ratio, screen.y * ratio)
    ctx.beginPath()
    CURSOR_OUTLINE.forEach(([px, py], index) => {
      if (index === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    })
    ctx.closePath()
    ctx.fillStyle = remote.colour
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1
    ctx.fill()
    ctx.stroke()
    ctx.font = '12px system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    const width = ctx.measureText(remote.name).width + 8
    ctx.fillStyle = remote.colour
    ctx.fillRect(12, 14, width, LABEL_HEIGHT_PX)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(remote.name, 16, 23)
    ctx.restore()
  }

  /** One Shape in its kind's drawing. Add a kind by adding a case here and a draw method. */
  private drawShape(shape: Shape, editingId: string | null): void {
    switch (shape.kind) {
      case 'rectangle':
        this.drawRectangle(shape)
        break
      case 'ellipse':
        this.drawEllipse(shape)
        break
      case 'freehand':
        this.drawFreehand(shape)
        break
      case 'arrow':
        this.drawArrow(shape.start, shape.end, shape.strokeColor, shape.strokeWidth)
        break
      case 'text':
        // The HTML text box shows the text while it is edited, so it is not drawn here.
        if (shape.id !== editingId) this.drawWrappedText(shape)
        break
      case 'sticky':
        this.drawSticky(shape, shape.id === editingId)
        break
    }
  }

  /** A straight line from start to end with an arrowhead at end. Its ends are the drawn points. */
  private drawArrow(start: Point, end: Point, color: string, strokeWidth: number): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineWidth = strokeWidth
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.lineTo(end.x, end.y)
    ctx.stroke()
    const angle = Math.atan2(end.y - start.y, end.x - start.x)
    const size = arrowHeadSize(strokeWidth)
    const spread = Math.PI / 6
    ctx.beginPath()
    ctx.moveTo(end.x, end.y)
    ctx.lineTo(end.x - size * Math.cos(angle - spread), end.y - size * Math.sin(angle - spread))
    ctx.lineTo(end.x - size * Math.cos(angle + spread), end.y - size * Math.sin(angle + spread))
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  /** Round handles at both ends of a selected arrow. */
  private drawArrowEndHandles(shape: ArrowShape, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.fillStyle = '#ffffff'
    ctx.lineWidth = unit
    for (const end of [shape.start, shape.end]) {
      ctx.beginPath()
      ctx.arc(end.x, end.y, (HANDLE_SIZE / 2) * unit, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }

  /** A highlight around a Shape that an arrow end would attach to. */
  private drawHighlight(shape: Shape, unit: number): void {
    const ctx = this.context
    const pad = HIGHLIGHT_PADDING * unit
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = 2 * unit
    ctx.strokeRect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2)
    ctx.restore()
  }

  /** A sticky note is a coloured square with its text on top. */
  private drawSticky(shape: StickyShape, hidden: boolean): void {
    const ctx = this.context
    ctx.fillStyle = shape.stickyColor
    ctx.fillRect(shape.x, shape.y, shape.width, shape.height)
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)'
    ctx.lineWidth = 1
    ctx.strokeRect(shape.x, shape.y, shape.width, shape.height)
    if (!hidden) this.drawWrappedText(shape)
  }

  /** Text in the stroke colour, wrapped to the box width. Board units, under the camera transform. */
  private drawWrappedText(shape: TextShape | StickyShape): void {
    const ctx = this.context
    ctx.save()
    ctx.font = `${shape.fontSize}px sans-serif`
    ctx.fillStyle = shape.strokeColor
    ctx.textBaseline = 'top'
    const lineHeight = lineHeightOf(shape.fontSize)
    const lines = wrapText(shape.text, Math.max(0, shape.width - 2 * TEXT_PADDING), (line) => ctx.measureText(line).width)
    lines.forEach((line, i) => {
      ctx.fillText(line, shape.x + TEXT_PADDING, shape.y + TEXT_PADDING + i * lineHeight)
    })
    ctx.restore()
  }

  /** A stroke is filled with its stroke colour; it has no fill of its own. */
  private drawFreehand(shape: FreehandShape): void {
    this.fillStroke(freehandBoardPoints(shape), shape.strokeColor, shape.strokeWidth, true)
  }

  private fillStroke(points: readonly FreehandPoint[], color: string, strokeWidth: number, complete: boolean): void {
    const ctx = this.context
    ctx.save()
    ctx.fillStyle = color
    ctx.fill(strokePath(points, strokeWidth, complete))
    ctx.restore()
  }

  private drawRectangle(shape: Shape): void {
    const ctx = this.context
    if (shape.fillColor !== 'transparent') {
      ctx.fillStyle = shape.fillColor
      ctx.fillRect(shape.x, shape.y, shape.width, shape.height)
    }
    ctx.strokeStyle = shape.strokeColor
    ctx.lineWidth = shape.strokeWidth
    ctx.strokeRect(shape.x, shape.y, shape.width, shape.height)
  }

  private drawEllipse(shape: Shape): void {
    const ctx = this.context
    ctx.beginPath()
    ctx.ellipse(
      shape.x + shape.width / 2,
      shape.y + shape.height / 2,
      shape.width / 2,
      shape.height / 2,
      0,
      0,
      Math.PI * 2,
    )
    if (shape.fillColor !== 'transparent') {
      ctx.fillStyle = shape.fillColor
      ctx.fill()
    }
    ctx.strokeStyle = shape.strokeColor
    ctx.lineWidth = shape.strokeWidth
    ctx.stroke()
  }

  private drawSelectedOutline(shape: Shape, unit: number): void {
    const ctx = this.context
    const pad = SELECTION_PADDING * unit
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = unit
    ctx.strokeRect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2)
    ctx.restore()
  }

  private drawHandles(bounds: Box, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = unit
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height)
    ctx.fillStyle = '#ffffff'
    const size = HANDLE_SIZE * unit
    const half = size / 2
    for (const point of Object.values(handlePoints(bounds))) {
      ctx.fillRect(point.x - half, point.y - half, size, size)
      ctx.strokeRect(point.x - half, point.y - half, size, size)
    }
    ctx.restore()
  }

  private drawDashed(box: Box, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.setLineDash([6 * unit, 4 * unit])
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = unit
    ctx.strokeRect(box.x, box.y, box.width, box.height)
    ctx.restore()
  }
}

/** Round a CSS-pixel rectangle outward to whole device pixels, so its edges are not anti-aliased. */
export function snapToDevicePixels(box: Box, ratio: number): Box {
  const left = Math.floor(box.x * ratio) / ratio
  const top = Math.floor(box.y * ratio) / ratio
  const right = Math.ceil((box.x + box.width) * ratio) / ratio
  const bottom = Math.ceil((box.y + box.height) * ratio) / ratio
  return { x: left, y: top, width: right - left, height: bottom - top }
}
