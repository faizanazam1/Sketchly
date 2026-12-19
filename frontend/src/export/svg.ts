import { freehandBoardPoints } from '../board/freehand'
import { geoPathData } from '../board/geoShapes'
import type { Shape } from '../board/types'
import { STICKY_RADIUS, STICKY_SHADOW, arrowHeadPoints, arrowShaftEnd, rectangleRadius } from '../canvas/paint'
import { outlinePathData, strokeOutline } from '../canvas/strokes'
import { BOARD_FONT_FAMILY, TEXT_PADDING, lineHeightOf, wrapText } from '../canvas/textLayout'
import { type ExportArea, exportArea } from './bounds'

/**
 * Width of a line of text, in Board units, for wrapping. A browser passes a measure that uses its
 * canvas, so the SVG wraps the way the Board does. Without one, an average glyph width is assumed.
 */
export type TextMeasure = (line: string, fontSize: number) => number

export interface SvgOptions {
  /** White background behind everything, or transparent. */
  readonly background: boolean
  /** The background's colour. Default white. */
  readonly backgroundColor?: string
  readonly measureText?: TextMeasure
}

/** Average glyph width of the Board face, in em. Used only when no measure is given. */
const APPROXIMATE_GLYPH_EM = 0.6

/** Id of the shadow filter sticky notes use. Defined once, only when the export has a sticky note. */
const STICKY_SHADOW_ID = 'sticky-shadow'

/**
 * An SVG document drawing the given Shapes in stacking order. Built from Shape values only, with no
 * canvas. The viewBox covers their painted bounds plus padding. Text is escaped for XML.
 */
export function boardToSvg(shapes: readonly Shape[], options: SvgOptions): string {
  const area = exportArea(shapes)
  const measure = options.measureText ?? approximateMeasure
  const body: string[] = []
  if (shapes.some((shape) => shape.kind === 'sticky')) body.push(stickyShadowFilter())
  if (options.background) body.push(backgroundRect(area, options.backgroundColor ?? '#ffffff'))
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

/** The sticky note shadow as an SVG filter: the canvas's offset layers, as drop shadows. */
function stickyShadowFilter(): string {
  const shadows = STICKY_SHADOW.map(
    (layer) =>
      `<feDropShadow dx="0" dy="${layer.dy}" stdDeviation="${layer.grow + 1}" flood-color="#1b1a18" flood-opacity="0.08"/>`,
  ).join('')
  return `<defs><filter id="${STICKY_SHADOW_ID}" x="-10%" y="-10%" width="120%" height="130%">${shadows}</filter></defs>`
}

function backgroundRect(area: ExportArea, color: string): string {
  return `<rect x="${area.x}" y="${area.y}" width="${area.width}" height="${area.height}" fill="${color}"/>`
}

function shapeToSvg(shape: Shape, measure: TextMeasure): string {
  switch (shape.kind) {
    case 'rectangle':
      return `<rect ${boxAttributes(shape)} rx="${num(rectangleRadius(shape.width, shape.height))}" ${paintAttributes(shape)} stroke-linejoin="round"/>`
    case 'ellipse': {
      const cx = shape.x + shape.width / 2
      const cy = shape.y + shape.height / 2
      return `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(shape.width / 2)}" ry="${num(shape.height / 2)}" ${paintAttributes(shape)}/>`
    }
    case 'diamond':
    case 'triangle':
    case 'hexagon':
    case 'star':
    case 'cloud':
    case 'heart':
      return `<path d="${geoPathData(shape.kind, shape, num)}" ${paintAttributes(shape)} stroke-linejoin="round"/>`
    case 'freehand': {
      const outline = strokeOutline(freehandBoardPoints(shape), shape.strokeWidth)
      if (outline.length === 0) return ''
      const d = outlinePathData(outline, num)
      return `<path d="${d}" fill="${escapeXml(shape.strokeColor)}"/>`
    }
    case 'arrow': {
      const { start, end, strokeWidth, arrowheads } = shape
      const color = escapeXml(shape.strokeColor)
      const shaftEnd = arrowheads === 'none' ? end : arrowShaftEnd(start, end, strokeWidth)
      const shaftStart = arrowheads === 'both' ? arrowShaftEnd(end, start, strokeWidth) : start
      const line =
        `<line x1="${num(shaftStart.x)}" y1="${num(shaftStart.y)}" x2="${num(shaftEnd.x)}" y2="${num(shaftEnd.y)}" ` +
        `stroke="${color}" stroke-width="${num(strokeWidth)}" stroke-linecap="round"/>`
      const head = (from: typeof start, to: typeof end) => {
        const points = arrowHeadPoints(from, to, strokeWidth).map((p) => `${num(p.x)},${num(p.y)}`).join(' ')
        return (
          `<polygon points="${points}" fill="${color}" stroke="${color}" ` +
          `stroke-width="${num(Math.max(1, strokeWidth / 2))}" stroke-linejoin="round"/>`
        )
      }
      return line + (arrowheads === 'none' ? '' : head(start, end)) + (arrowheads === 'both' ? head(end, start) : '')
    }
    case 'text':
      return textToSvg(shape.x, shape.y, shape.width, shape.fontSize, shape.text, shape.strokeColor, measure)
    case 'sticky': {
      const box =
        `<rect x="${num(shape.x)}" y="${num(shape.y)}" width="${num(shape.width)}" height="${num(shape.height)}" ` +
        `rx="${STICKY_RADIUS}" fill="${escapeXml(shape.stickyColor)}" filter="url(#${STICKY_SHADOW_ID})"/>`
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
    `<text font-family="${escapeXml(BOARD_FONT_FAMILY)}" font-size="${num(fontSize)}" fill="${escapeXml(color)}" ` +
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
