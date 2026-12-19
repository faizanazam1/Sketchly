/**
 * The colours the canvas paints for its own UI (grid, selection, handles, marquee). They come from
 * the `--canvas-*` design tokens, read once from the CSS custom properties. These are the light theme's
 * colours in both themes: in dark mode the whole canvas is shown through `--canvas-filter`. The fallbacks
 * equal the token values, so the lab, the tests and environments without the stylesheet paint the same.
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
    accent: read('--canvas-accent', FALLBACK_PALETTE.accent),
    grid: read('--canvas-grid', FALLBACK_PALETTE.grid),
    surface: read('--canvas-surface', FALLBACK_PALETTE.surface),
  }
}
