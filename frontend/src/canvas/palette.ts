/**
 * The colours the canvas paints for its own UI (grid, selection, handles, marquee). They come from
 * the design tokens, read once from the CSS custom properties. The fallbacks equal the token values,
 * so the lab, the tests and environments without the stylesheet paint the same colours.
 */
export interface CanvasPalette {
  readonly accent: string
  /** The Board's dot grid. */
  readonly grid: string
  readonly surface: string
}

export const FALLBACK_PALETTE: CanvasPalette = {
  accent: '#0e7490',
  grid: '#d3cec5',
  surface: '#ffffff',
}

let cached: CanvasPalette | null = null

/** The canvas palette. The custom properties are read on first use and kept for the page's life. */
export function canvasPalette(): CanvasPalette {
  if (cached) return cached
  cached = readPalette()
  return cached
}

function readPalette(): CanvasPalette {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return FALLBACK_PALETTE
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback
  return {
    accent: read('--color-accent', FALLBACK_PALETTE.accent),
    grid: read('--color-grid', FALLBACK_PALETTE.grid),
    surface: read('--color-surface', FALLBACK_PALETTE.surface),
  }
}
