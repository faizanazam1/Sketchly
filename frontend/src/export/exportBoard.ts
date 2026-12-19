import type { BoardModel } from '../board/BoardModel'
import type { Shape } from '../board/types'
import { type Theme, toDarkColor } from '../theme'
import { exportArea, shapesToExport } from './bounds'
import { renderPng } from './png'
import { boardFont } from '../canvas/textLayout'
import { type TextMeasure, boardToSvg } from './svg'

export type ExportFormat = 'svg' | 'png'

export interface ExportOptions {
  readonly format: ExportFormat
  /** The Shapes to export. Empty or missing means the whole Board. */
  readonly shapeIds?: readonly string[]
  /** White background, or transparent. */
  readonly background: boolean
  /** PNG only: 1x or 2x the Board's units. Ignored for SVG. */
  readonly scale: 1 | 2
  /**
   * The colours of the file. `dark` gives every colour as the dark theme shows it on screen (the same
   * filter), on a near-black background. Default light: the stored colours.
   */
  readonly theme?: Theme
}

/** The read-only part of a Board that export needs. Any Board copy satisfies it. */
export type ExportSource = Pick<BoardModel, 'getShapes'>

/**
 * Export the selected Shapes, or the whole Board, as a file. Built only from Board model queries,
 * so the result is the same for Editors, Viewers, Locked Boards and offline copies. Rejects when
 * there is nothing to export.
 */
export async function exportBoard(board: ExportSource, options: ExportOptions): Promise<Blob> {
  const chosen = shapesToExport(board.getShapes(), options.shapeIds)
  if (chosen.length === 0) throw new Error('Nothing to export')
  const dark = options.theme === 'dark'
  const shapes = dark ? chosen.map(darkShape) : chosen
  const backgroundColor = dark ? toDarkColor('#ffffff') : '#ffffff'
  if (options.format === 'svg') {
    const svg = boardToSvg(shapes, { background: options.background, backgroundColor, measureText: canvasTextMeasure() })
    return new Blob([svg], { type: 'image/svg+xml' })
  }
  return renderPng(shapes, exportArea(shapes), { ...options, backgroundColor })
}

/** The file name for an export: the scope (selection or Board) and the format's extension. */
export function exportFileName(format: ExportFormat, selectionOnly: boolean): string {
  return `sketchly-${selectionOnly ? 'selection' : 'board'}.${format}`
}

/** Start a browser download of a Blob under the given file name. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  // Revoke later: some browsers still need the URL for a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Measures text with the browser's canvas, so SVG wraps exactly as the Board does. */
function canvasTextMeasure(): TextMeasure | undefined {
  if (typeof document === 'undefined') return undefined
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return undefined
  return (line, fontSize) => {
    ctx.font = boardFont(fontSize)
    return ctx.measureText(line).width
  }
}

/** A Shape with its colours as the dark theme shows them. Geometry and text are unchanged. */
export function darkShape(shape: Shape): Shape {
  const themed = { ...shape, strokeColor: toDarkColor(shape.strokeColor), fillColor: toDarkColor(shape.fillColor) }
  return themed.kind === 'sticky' ? { ...themed, stickyColor: toDarkColor(themed.stickyColor) } : themed
}
