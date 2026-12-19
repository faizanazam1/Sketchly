/**
 * The interface theme: light or dark, or follow the system. The choice is per browser (stored in
 * localStorage) and never part of a Board: each Participant sees the Board in their own theme.
 *
 * In dark mode the Board canvas is shown through a CSS filter (`--canvas-dark-filter`) that inverts its
 * lightness and keeps hues, so stored Shape colours never change. `toDarkColor` applies the same filter to
 * one colour, for exports in the dark theme.
 */
export type ThemePreference = 'system' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'sketchly.theme'
const PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark']

type Listener = () => void
const listeners = new Set<Listener>()
let preference: ThemePreference = readStoredPreference()

function readStoredPreference(): ThemePreference {
  try {
    const stored = globalThis.localStorage?.getItem(THEME_STORAGE_KEY)
    return PREFERENCES.includes(stored as ThemePreference) ? (stored as ThemePreference) : 'system'
  } catch {
    return 'system'
  }
}

function systemTheme(): Theme {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function themePreference(): ThemePreference {
  return preference
}

/** The theme in effect: the preference, or the system's when the preference is "system". */
export function resolvedTheme(): Theme {
  return preference === 'system' ? systemTheme() : preference
}

export function setThemePreference(next: ThemePreference): void {
  preference = next
  try {
    if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // Storage may be unavailable (private mode); the choice then lasts for this page only.
  }
  applyTheme()
}

/** The next preference in the switch's cycle: system, light, dark. */
export function nextPreference(current: ThemePreference): ThemePreference {
  return PREFERENCES[(PREFERENCES.indexOf(current) + 1) % PREFERENCES.length]
}

export function subscribeTheme(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Put the theme on the document element and tell subscribers. index.html does the same before first paint. */
export function applyTheme(): void {
  if (typeof document !== 'undefined') {
    const theme = resolvedTheme()
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121416' : '#0e7490')
  }
  for (const listener of listeners) listener()
}

/** Follow the system theme while the preference is "system". Call once at start-up. */
export function startTheme(): void {
  applyTheme()
  if (typeof matchMedia !== 'function') return
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (preference === 'system') applyTheme()
  })
}

/** How much the dark filter inverts: not fully, so white becomes a soft near-black rather than pure black. */
export const DARK_INVERT = 0.93

/**
 * One colour as the dark canvas filter shows it: `invert(93%)` then `hue-rotate(180deg)`, in sRGB, the
 * order and colour space browsers use for CSS filters. Keeps "transparent" and any colour it cannot read.
 */
export function toDarkColor(color: string): string {
  const rgb = parseHex(color)
  if (!rgb) return color
  const inverted = rgb.map((channel) => DARK_INVERT + channel * (1 - 2 * DARK_INVERT))
  const [r, g, b] = inverted
  // hue-rotate(180deg): the Filter Effects matrix with cos = -1, sin = 0.
  const rotated = [
    -0.574 * r + 1.43 * g + 0.144 * b,
    0.426 * r + 0.43 * g + 0.144 * b,
    0.426 * r + 1.43 * g - 0.856 * b,
  ]
  return `#${rotated.map((channel) => toHexByte(channel)).join('')}`
}

function parseHex(color: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (!match) return null
  const hex = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1]
  return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]
}

function toHexByte(channel: number): string {
  return Math.round(Math.min(1, Math.max(0, channel)) * 255)
    .toString(16)
    .padStart(2, '0')
}
