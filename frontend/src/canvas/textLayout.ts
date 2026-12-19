/** Padding, in Board units, between a text or sticky Shape's box and its text. */
export const TEXT_PADDING = 8

/**
 * The face Board text is set in, on the canvas, in the text box and in SVG exports. It is the
 * interface font (bundled with the app), with system fallbacks for an exported SVG opened elsewhere.
 */
export const BOARD_FONT_FAMILY = "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif"

/** The CSS font shorthand for Board text at a size, in whatever units the caller draws in. */
export function boardFont(fontSize: number): string {
  return `${fontSize}px ${BOARD_FONT_FAMILY}`
}

/** Line height for a font size, in Board units. Shared by the renderer and the text box. */
export function lineHeightOf(fontSize: number): number {
  return fontSize * 1.25
}

/**
 * Splits text into lines that fit `maxWidth`, measured with `measure`. Newlines start a new line,
 * words wrap at spaces, and a word wider than the box is broken between characters.
 */
export function wrapText(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let current = ''
    for (const word of paragraph.split(' ')) {
      const candidate = current === '' ? word : `${current} ${word}`
      if (measure(candidate) <= maxWidth) {
        current = candidate
        continue
      }
      if (current !== '') lines.push(current)
      current = ''
      for (const character of word) {
        const extended = current + character
        if (current !== '' && measure(extended) > maxWidth) {
          lines.push(current)
          current = character
        } else {
          current = extended
        }
      }
    }
    lines.push(current)
  }
  return lines
}

/**
 * A height, in Board units, that surely contains the text when it wraps to `width`: a line count
 * that never comes out low. Used for painted bounds, which are needed before any measuring.
 * Glyphs are assumed at most one font size wide, which is wider than any common face.
 */
export function textHeightUpperBound(text: string, width: number, fontSize: number): number {
  const charsPerLine = Math.max(1, Math.floor((width - 2 * TEXT_PADDING) / fontSize))
  let lines = 0
  for (const paragraph of text.split('\n')) {
    lines += Math.max(1, Math.ceil(paragraph.length / charsPerLine))
  }
  return 2 * TEXT_PADDING + lines * lineHeightOf(fontSize)
}
