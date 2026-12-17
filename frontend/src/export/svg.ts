import { freehandBoardPoints } from '../board/freehand'
import type { Shape } from '../board/types'
import { arrowHeadPoints } from '../canvas/paint'
import { strokeOutline } from '../canvas/strokes'
import { TEXT_PADDING, lineHeightOf, wrapText } from '../canvas/textLayout'
import { type ExportArea, exportArea } from './bounds'

/**
 * Width of a line of text, in Board units, for wrapping. A browser passes a measure that uses its
 * canvas, so the SVG wraps the way the Board does. Without one, an average glyph width is assumed.
 */
export type TextMeasure = (line: string, fontSize: number) => number

export interface SvgOptions {
  /** White background behind everything, or transparent. */
  readonly background: boolean
  readonly measureText?: TextMeasure
}

/** Average glyph width of a sans-serif face, in em. Used only when no measure is given. */
const APPROXIMATE_GLYPH_EM = 0.6

const STICKY_EDGE = 'rgba(0, 0, 0, 0.15)'

/**
 * An SVG document drawing the given Shapes in stacking order. Built from Shape values only, with no
 * canvas. The viewBox covers their painted bounds plus padding. Text is escaped for XML.
 */
export function boardToSvg(shapes: readonly Shape[], options: SvgOptions): string {
  const area = exportArea(shapes)
  const measure = options.measureText ?? approximateMeasure
  const body: string[] = []
  if (options.background) body.push(backgroundRect(area))
  for (const shape of shapes) {
    const markup = shapeToSvg(shape, measure)
    if (markup) body.push(markup)
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${area.x} ${area.y} ${area.width} ${area.height}" ` +
      `width="${area.width}" height="${area.height}">`,
    ...body,
    '</svg>',
    '',
  ].join('\n')
}

function approximateMeasure(line: string, fontSize: number): number {
  return [...line].length * fontSize * APPROXIMATE_GLYPH_EM
}

function backgroundRect(area: ExportArea): string {
  return `<rect x="${area.x}" y="${area.y}" width="${area.width}" height="${area.height}" fill="#ffffff"/>`
}

function shapeToSvg(shape: Shape, measure: TextMeasure): string {
  switch (shape.kind) {
    case 'rectangle':
      return `<rect ${boxAttributes(shape)} ${paintAttributes(shape)}/>`
    case 'ellipse': {
      const cx = shape.x + shape.width / 2
      const cy = shape.y + shape.height / 2
      return `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(shape.width / 2)}" ry="${num(shape.height / 2)}" ${paintAttributes(shape)}/>`
    }
    case 'freehand': {
      const outline = strokeOutline(freehandBoardPoints(shape), shape.strokeWidth, true)
      if (outline.length === 0) return ''
      const d = outline.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${num(x)} ${num(y)}`).join(' ') + ' Z'
      return `<path d="${d}" fill="${escapeXml(shape.strokeColor)}"/>`
    }
    case 'arrow': {
      const [tip, left, right] = arrowHeadPoints(shape.start, shape.end, shape.strokeWidth)
      const line =
        `<line x1="${num(shape.start.x)}" y1="${num(shape.start.y)}" x2="${num(shape.end.x)}" y2="${num(shape.end.y)}" ` +
        `stroke="${escapeXml(shape.strokeColor)}" stroke-width="${num(shape.strokeWidth)}"/>`
      const points = [tip, left, right].map((p) => `${num(p.x)},${num(p.y)}`).join(' ')
      return `${line}<polygon points="${points}" fill="${escapeXml(shape.strokeColor)}"/>`
    }
    case 'text':
      return textToSvg(shape.x, shape.y, shape.width, shape.fontSize, shape.text, shape.strokeColor, measure)
    case 'sticky': {
      const box =
        `<rect x="${num(shape.x)}" y="${num(shape.y)}" width="${num(shape.width)}" height="${num(shape.height)}" ` +
        `fill="${escapeXml(shape.stickyColor)}" stroke="${STICKY_EDGE}" stroke-width="1"/>`
      const text = textToSvg(shape.x, shape.y, shape.width, shape.fontSize, shape.text, shape.strokeColor, measure)
      return box + text
    }
  }
}

function boxAttributes(shape: Shape): string {
  return `x="${num(shape.x)}" y="${num(shape.y)}" width="${num(shape.width)}" height="${num(shape.height)}"`
}

/** Fill (none when transparent) and stroke, shared by rectangles and ellipses. */
function paintAttributes(shape: Shape): string {
  const fill = shape.fillColor === 'transparent' ? 'none' : escapeXml(shape.fillColor)
  return `fill="${fill}" stroke="${escapeXml(shape.strokeColor)}" stroke-width="${num(shape.strokeWidth)}"`
}

/**
 * Wrapped text as one `<text>` with a `<tspan>` per line. Lines are placed from the top of the box,
 * like the canvas does (`text-before-edge`). `xml:space` keeps runs of spaces.
 */
function textToSvg(
  x: number,
  y: number,
  width: number,
  fontSize: number,
  text: string,
  color: string,
  measure: TextMeasure,
): string {
  const lines = wrapText(text, Math.max(0, width - 2 * TEXT_PADDING), (line) => measure(line, fontSize))
  const lineHeight = lineHeightOf(fontSize)
  const left = x + TEXT_PADDING
  const top = y + TEXT_PADDING
  const tspans = lines
    .map((line, i) => `<tspan x="${num(left)}" y="${num(top + i * lineHeight)}">${escapeXml(line)}</tspan>`)
    .join('')
  return (
    `<text font-family="sans-serif" font-size="${num(fontSize)}" fill="${escapeXml(color)}" ` +
    `dominant-baseline="text-before-edge" xml:space="preserve">${tspans}</text>`
  )
}

/** Round a coordinate for output. Rounding keeps the markup short and is far below a pixel. */
function num(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

/** Escapes the five XML-significant characters, for text content and attribute values. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
