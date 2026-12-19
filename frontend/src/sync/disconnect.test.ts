import { describe, expect, it } from 'vitest'
import { disconnectMessage, reasonForCloseCode } from './disconnect'

describe('disconnect reasons', () => {
  it('explains each reason in plain words', () => {
    expect(disconnectMessage('link_replaced')).toBe(
      'The Owner replaced this link, so it no longer works. Ask them for the new one.',
    )
    expect(disconnectMessage('link_expired')).toBe('This link has expired.')
    expect(disconnectMessage('deleted')).toBe('This Board was deleted by its Owner.')
    expect(disconnectMessage('removed')).toBe('The Owner removed you from this Board.')
  })

  it('maps the terminal close codes 4410 to 4413 to their reasons', () => {
    expect(reasonForCloseCode(4410)).toBe('link_replaced')
    expect(reasonForCloseCode(4411)).toBe('link_expired')
    expect(reasonForCloseCode(4412)).toBe('deleted')
    expect(reasonForCloseCode(4413)).toBe('removed')
  })

  it('maps every other close code to no disconnect reason', () => {
    for (const code of [1000, 1011, 4000, 4400, 4404, 4409]) {
      expect(reasonForCloseCode(code)).toBeNull()
    }
  })
})
