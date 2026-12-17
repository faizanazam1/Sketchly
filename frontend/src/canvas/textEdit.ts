/** One contiguous change between two strings: `removed` code units at `index` became `inserted`. */
export interface TextChange {
  readonly index: number
  readonly removed: number
  readonly inserted: string
}

/**
 * The minimal change that turns `prev` into `next`: the common prefix and suffix are kept, and
 * everything between them is replaced. Indices are UTF-16 code units, as in Yjs `Y.Text`.
 */
export function diffText(prev: string, next: string): TextChange {
  const shorter = Math.min(prev.length, next.length)
  let start = 0
  while (start < shorter && prev[start] === next[start]) start++
  let prevEnd = prev.length
  let nextEnd = next.length
  while (prevEnd > start && nextEnd > start && prev[prevEnd - 1] === next[nextEnd - 1]) {
    prevEnd--
    nextEnd--
  }
  return { index: start, removed: prevEnd - start, inserted: next.slice(start, nextEnd) }
}

/**
 * Where a caret at `caret` in `prev` lands in `next` after a remote change. Before the changed
 * region it stays put, after it moves by the change in length, and inside it moves to the end of
 * the new text in that region.
 */
export function mapCaret(prev: string, next: string, caret: number): number {
  const change = diffText(prev, next)
  if (caret <= change.index) return caret
  if (caret >= change.index + change.removed) return caret + (next.length - prev.length)
  return change.index + change.inserted.length
}
