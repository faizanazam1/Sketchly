import { describe, expect, it } from 'vitest'
import { diffText, mapCaret } from './textEdit'

describe('diffText', () => {
  it('finds a pure insertion', () => {
    expect(diffText('ac', 'abc')).toEqual({ index: 1, removed: 0, inserted: 'b' })
  })

  it('finds a pure deletion', () => {
    expect(diffText('abc', 'ac')).toEqual({ index: 1, removed: 1, inserted: '' })
  })

  it('finds a replacement over a selection', () => {
    expect(diffText('hello', 'hEYo')).toEqual({ index: 1, removed: 3, inserted: 'EY' })
  })

  it('reports no change for equal strings', () => {
    expect(diffText('same', 'same')).toEqual({ index: 4, removed: 0, inserted: '' })
  })
})

describe('mapCaret', () => {
  it('keeps the caret before a remote change', () => {
    expect(mapCaret('abcd', 'abcdX', 1)).toBe(1)
  })

  it('shifts the caret after a remote change by its length difference', () => {
    expect(mapCaret('abcd', 'Xabcd', 2)).toBe(3)
    expect(mapCaret('abcd', 'Xabcd', 4)).toBe(5)
    expect(mapCaret('abcd', 'ad', 4)).toBe(2)
  })

  it('moves a caret inside a changed region to the end of the new text', () => {
    expect(mapCaret('abcd', 'abXYd', 3)).toBe(4)
  })
})
