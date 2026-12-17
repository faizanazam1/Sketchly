/** Padding, in Board units, between a text or sticky Shape's box and its text. */
export const TEXT_PADDING = 8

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
