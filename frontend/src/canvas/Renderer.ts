import { DEFAULT_STYLE } from '../board/BoardModel'
import { strokeSize } from '../board/freehand'
import { boxesOverlap, inflate, unionBoxes } from '../board/geometry'
import type { ArrowShape, Box, Point, Shape } from '../board/types'
import { boxOfPoints } from '../board/arrows'
import type { ArrowDraftStyle, StrokeDraft } from '../tools/types'
import { traceGeoPath } from '../board/geoShapes'
import type { ResolvedPreview } from '../presence/preview'
import { type CameraState, boardToScreen, screenBoxToBoard } from './Camera'
import { HANDLE_SIZE, handlePoints } from './handles'
import { paintGrid } from './grid'
import { type CanvasPalette, canvasPalette } from './palette'
import { STICKY_SHADOW_REACH, arrowHeadSize, paintArrow, paintShape, paintStroke, roundedRectPath } from './paint'
import { BOARD_FONT_FAMILY, textHeightUpperBound } from './textLayout'

export { arrowHeadSize } from './paint'

/** One other Participant as the renderer draws them. Cursor and selection are in Board space. */
export interface RemoteView {
  readonly name: string
  readonly colour: string
  readonly cursor: { readonly x: number; readonly y: number } | null
  readonly selection: readonly string[]
  /** Viewers are labelled "(viewing)" next to their cursor. Absent means an editor. */
  readonly role?: 'editor' | 'viewer'
}

/** The text beside a remote cursor: the name, with "(viewing)" for a Viewer. */
export function remoteLabel(remote: RemoteView): string {
  return remote.role === 'viewer' ? `${remote.name} (viewing)` : remote.name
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

/** Extra room, in Board units, around an arrow draft so its arrowhead is repainted. */
export const ARROW_DRAFT_SLACK = arrowHeadSize(DEFAULT_STYLE.strokeWidth) + DEFAULT_STYLE.strokeWidth
/** Opacity of a remote Preview's copies of Shapes, so the committed Board shows through. */
const GHOST_ALPHA = 0.5
/** Opacity of a remote arrow draft. */
const DRAFT_ALPHA = 0.6

/**
 * Board-space rectangle covering what a remote Preview paints: a stroke, the copies of Shapes
 * being moved or resized (with their outline), or a draft box or arrow. `unit` is Board units
 * per CSS pixel. Null when there is nothing to paint.
 */
export function previewBox(preview: ResolvedPreview, unit: number): Box | null {
  switch (preview.kind) {
    case 'stroke':
      return draftBounds({ points: preview.points, strokeColor: preview.colour, strokeWidth: preview.strokeWidth })
    case 'ghosts': {
      const parts = preview.shapes.map((shape) => inflate(paintedBounds(shape), REMOTE_SELECTION_PADDING_PX * unit))
      return parts.length > 0 ? unionBoxes(parts) : null
    }
    case 'outline':
      return inflate(preview.box, unit)
    case 'arrow':
      return inflate(boxOfPoints([preview.start, preview.end]), ARROW_DRAFT_SLACK)
  }
}

/**
 * Board-space rectangle covering everything the remote Participants paint: their cursors, the
 * outlines of their selections and their Previews. BoardView compares it with the previous frame
 * to find the regions to repaint. Null when no remote paints anything.
 */
export function remoteOverlayBox(
  camera: CameraState,
  remotes: readonly RemoteView[],
  shapes: readonly Shape[],
  previews: readonly ResolvedPreview[] = [],
): Box | null {
  const parts: Box[] = []
  const unit = 1 / camera.zoom
  for (const remote of remotes) {
    if (remote.cursor) {
      parts.push(screenBoxToBoard(camera, remoteCursorScreenBox(boardToScreen(camera, remote.cursor), remoteLabel(remote))))
    }
    if (remote.selection.length === 0) continue
    const selected = new Set(remote.selection)
    for (const shape of shapes) {
      if (selected.has(shape.id)) parts.push(inflate(paintedBounds(shape), REMOTE_SELECTION_PADDING_PX * unit))
    }
  }
  for (const preview of previews) {
    const box = previewBox(preview, unit)
    if (box) parts.push(box)
  }
  return parts.length > 0 ? unionBoxes(parts) : null
}

/** Everything the renderer draws for one frame. The renderer holds no state of its own. */
export interface Scene {
  readonly shapes: readonly Shape[]
  readonly selectedIds: ReadonlySet<string>
  /** Bounding box of the selection, drawn with resize handles. Null when no selection is shown. */
  readonly selectionBounds: Box | null
  /** A dashed outline: the marquee of a box selection. */
  readonly outline: Box | null
  /** A geometric Shape being drawn, painted as it will be committed. */
  readonly draft?: Shape | null
  /** A freehand stroke still being drawn. */
  readonly stroke?: StrokeDraft | null
  /** Other Participants: their cursors and selections. */
  readonly remotes?: readonly RemoteView[]
  /** The Shape an arrow end would attach to, drawn with a highlight. */
  readonly highlightId?: string | null
  /** An arrow being drawn, not yet a Shape, in the style it will be committed with (the default style when none is given). */
  readonly arrowDraft?: { readonly start: Point; readonly end: Point; readonly style?: ArrowDraftStyle } | null
  /** The text or sticky Shape being edited in the HTML text box. Its text is not drawn here. */
  readonly editingId?: string | null
  /** Other Participants' Previews, resolved to Board geometry. Drawn above the Board, below cursors. */
  readonly previews?: readonly ResolvedPreview[]
}

/** Where the scene is painted: the camera, and the screen rectangle (CSS pixels) to repaint. */
export interface PaintView {
  readonly camera: CameraState
  /** Null repaints the whole canvas. Otherwise only this rectangle is cleared and repainted. */
  readonly clip: Box | null
}

/** Gap between a selected Shape and its outline, in CSS pixels. */
const SELECTION_PADDING = 3
/** Gap between a highlighted attach target and its outline, in CSS pixels. */
const HIGHLIGHT_PADDING = 6
/** Fill of the marquee (the dragged selection box), as a share of the accent colour. */
const MARQUEE_FILL_ALPHA = 0.08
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
    // A sticky note's soft shadow reaches a few units past its card.
    const height = Math.max(shape.height, textHeightUpperBound(shape.text, shape.width, shape.fontSize))
    return inflate({ x: shape.x, y: shape.y, width: shape.width, height }, shape.kind === 'sticky' ? STICKY_SHADOW_REACH : 1)
  }
  const half = shape.strokeWidth / 2
  return {
    x: shape.x - half,
    y: shape.y - half,
    width: shape.width + shape.strokeWidth,
    height: shape.height + shape.strokeWidth,
  }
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
  private readonly palette: CanvasPalette
  private ratio = 1

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D is not available')
    this.context = context
    this.palette = canvasPalette()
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
    paintGrid(ctx, camera, area, ratio)
    ctx.setTransform(ratio * zoom, 0, 0, ratio * zoom, -camera.x * zoom * ratio, -camera.y * zoom * ratio)

    const unit = 1 / zoom
    const region = inflate(screenBoxToBoard(camera, area), CULL_SLACK_PX * unit)
    let drawn = 0
    for (const shape of scene.shapes) {
      if (!boxesOverlap(paintedBounds(shape), region)) continue
      drawn += 1
      paintShape(this.context, shape, scene.editingId ?? null)
    }
    if (scene.draft && boxesOverlap(paintedBounds(scene.draft), region)) paintShape(this.context, scene.draft)
    if (scene.stroke) {
      const bounds = draftBounds(scene.stroke)
      if (bounds && boxesOverlap(bounds, region)) {
        paintStroke(this.context, scene.stroke.points, scene.stroke.strokeColor, scene.stroke.strokeWidth)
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
      const style = scene.arrowDraft.style ?? { ...DEFAULT_STYLE, arrowheads: 'end' as const }
      paintArrow(this.context, scene.arrowDraft.start, scene.arrowDraft.end, style.strokeColor, style.strokeWidth, style.arrowheads)
    }
    if (scene.outline && boxesOverlap(scene.outline, region)) this.drawMarquee(scene.outline, unit)
    // Remote presence last, so it sits above the local overlays. Cursors are drawn in screen space.
    const remotes = scene.remotes ?? []
    for (const remote of remotes) this.drawRemoteSelection(remote, scene.shapes, unit, region)
    for (const preview of scene.previews ?? []) this.drawPreview(preview, unit, region)
    for (const remote of remotes) this.drawRemoteCursor(remote, camera, area, ratio)
    ctx.restore()
    return drawn
  }

  /**
   * Another Participant's Preview, in their colour. A stroke is its outline so far; moved or
   * resized Shapes are copies drawn semi-transparent over the committed Board; drafts are dashed.
   */
  private drawPreview(preview: ResolvedPreview, unit: number, region: Box): void {
    const bounds = previewBox(preview, unit)
    if (!bounds || !boxesOverlap(bounds, region)) return
    const ctx = this.context
    ctx.save()
    switch (preview.kind) {
      case 'stroke':
        paintStroke(ctx, preview.points, preview.colour, preview.strokeWidth)
        break
      case 'ghosts': {
        ctx.globalAlpha = GHOST_ALPHA
        for (const shape of preview.shapes) {
          if (boxesOverlap(paintedBounds(shape), region)) paintShape(ctx, shape)
        }
        ctx.globalAlpha = 1
        ctx.setLineDash([4 * unit, 3 * unit])
        ctx.strokeStyle = preview.colour
        ctx.lineWidth = 1.5 * unit
        const pad = REMOTE_SELECTION_PADDING_PX * unit
        for (const shape of preview.shapes) {
          ctx.strokeRect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2)
        }
        break
      }
      case 'outline': {
        const { x, y, width, height } = preview.box
        ctx.setLineDash([6 * unit, 4 * unit])
        ctx.strokeStyle = preview.colour
        ctx.lineWidth = 1.5 * unit
        if (preview.shape === 'rectangle') {
          ctx.strokeRect(x, y, width, height)
        } else if (preview.shape === 'ellipse') {
          ctx.beginPath()
          ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2)
          ctx.stroke()
        } else {
          traceGeoPath(ctx, preview.shape, preview.box)
          ctx.stroke()
        }
        break
      }
      case 'arrow':
        ctx.globalAlpha = DRAFT_ALPHA
        paintArrow(ctx, preview.start, preview.end, preview.colour, DEFAULT_STYLE.strokeWidth)
        break
    }
    ctx.restore()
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
    if (!boxesOverlap(remoteCursorScreenBox(screen, remoteLabel(remote)), area)) return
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
    ctx.font = `600 11px ${BOARD_FONT_FAMILY}`
    ctx.textBaseline = 'middle'
    const label = remoteLabel(remote)
    const width = ctx.measureText(label).width + 12
    ctx.fillStyle = remote.colour
    roundedRectPath(ctx, 12, 14, width, LABEL_HEIGHT_PX, 6)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, 18, 14 + LABEL_HEIGHT_PX / 2)
    ctx.restore()
  }

  /** Round handles at both ends of a selected arrow. */
  private drawArrowEndHandles(shape: ArrowShape, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = this.palette.accent
    ctx.fillStyle = this.palette.surface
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
    ctx.strokeStyle = this.palette.accent
    ctx.lineWidth = 2 * unit
    ctx.strokeRect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2)
    ctx.restore()
  }

  private drawSelectedOutline(shape: Shape, unit: number): void {
    const ctx = this.context
    const pad = SELECTION_PADDING * unit
    ctx.save()
    ctx.strokeStyle = this.palette.accent
    ctx.lineWidth = unit
    ctx.strokeRect(shape.x - pad, shape.y - pad, shape.width + pad * 2, shape.height + pad * 2)
    ctx.restore()
  }

  private drawHandles(bounds: Box, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.strokeStyle = this.palette.accent
    ctx.lineWidth = unit
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height)
    ctx.fillStyle = this.palette.surface
    const size = HANDLE_SIZE * unit
    const half = size / 2
    for (const point of Object.values(handlePoints(bounds))) {
      ctx.fillRect(point.x - half, point.y - half, size, size)
      ctx.strokeRect(point.x - half, point.y - half, size, size)
    }
    ctx.restore()
  }

  /** The marquee: a 1 px accent stroke over a faint accent fill. */
  private drawMarquee(box: Box, unit: number): void {
    const ctx = this.context
    ctx.save()
    ctx.fillStyle = withAlpha(this.palette.accent, MARQUEE_FILL_ALPHA)
    ctx.fillRect(box.x, box.y, box.width, box.height)
    ctx.strokeStyle = this.palette.accent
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

/** An `#rrggbb` colour with an alpha, as `rgb()`/`rgba()` for the canvas. */
function withAlpha(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!match) return hex
  const value = parseInt(match[1], 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}
