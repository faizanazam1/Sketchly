import { describe, expect, it } from 'vitest'
import { refusalMessage } from './refusal'
import type { RefusalReason } from './WebsocketProvider'

describe('refusalMessage', () => {
  it('names each refusal reason in plain words', () => {
    expect(refusalMessage('locked')).toBe('The Owner locked this Board, so your changes were not saved.')
    expect(refusalMessage('too_large')).toBe('The Board is over its size limit, so your changes were not saved.')
    expect(refusalMessage('viewer')).toBe('This link is view-only, so your changes were not saved.')
  })

  it('says the changes were not saved for every reason', () => {
    const reasons: RefusalReason[] = ['locked', 'too_large', 'viewer']
    for (const reason of reasons) expect(refusalMessage(reason)).toMatch(/not saved/)
  })
})
