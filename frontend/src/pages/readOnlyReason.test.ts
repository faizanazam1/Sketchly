import { describe, expect, it } from 'vitest'
import {
  LOCKED_READ_ONLY_REASON,
  OVER_LIMIT_READ_ONLY_REASON,
  VIEWER_READ_ONLY_REASON,
  readOnlyReasonFor,
} from './readOnlyReason'

describe('readOnlyReasonFor', () => {
  it('leaves an Editor on a Board under its limit free to edit', () => {
    expect(readOnlyReasonFor('editor', false)).toBeNull()
  })

  it('makes a Viewer read-only with the viewer reason', () => {
    expect(readOnlyReasonFor('viewer', false)).toBe(VIEWER_READ_ONLY_REASON)
  })

  it('makes every Participant read-only once the Board is at its size limit', () => {
    expect(readOnlyReasonFor('editor', true)).toBe(OVER_LIMIT_READ_ONLY_REASON)
    expect(readOnlyReasonFor('viewer', true)).toBe(OVER_LIMIT_READ_ONLY_REASON)
  })
  it('names the lock first, for every role, even when the Board is also full', () => {
    expect(readOnlyReasonFor('editor', false, true)).toBe(LOCKED_READ_ONLY_REASON)
    expect(readOnlyReasonFor('viewer', true, true)).toBe(LOCKED_READ_ONLY_REASON)
  })
})
