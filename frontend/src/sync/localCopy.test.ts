import { describe, expect, it } from 'vitest'
import { hashSecret } from './localCopy'

describe('hashSecret', () => {
  it('is the SHA-256 hex digest of the secret', async () => {
    expect(await hashSecret('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('never returns the secret itself', async () => {
    const hash = await hashSecret('AAAAAAAAAAAAAAAAAAAAAA')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain('AAAA')
  })
})
