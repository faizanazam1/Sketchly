import { describe, expect, it, vi } from 'vitest'
import { setBoardLocked, webSocketUrl } from './api'

describe('webSocketUrl', () => {
  it('uses ws for an http backend', () => {
    expect(webSocketUrl('http://localhost:8000')).toBe('ws://localhost:8000/api/ws')
  })

  it('uses wss for the https backend a deployed frontend points at', () => {
    expect(webSocketUrl('https://sketchly-backend.onrender.com')).toBe(
      'wss://sketchly-backend.onrender.com/api/ws',
    )
  })
})

describe('setBoardLocked', () => {
  it('posts to the lock endpoint with the Owner secret in the Authorization header, never in the URL', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    vi.stubGlobal(
      'fetch',
      async (url: string, init?: RequestInit) => {
        calls.push({ url, init })
        return new Response(JSON.stringify({ locked: true }), { status: 200 })
      },
    )
    try {
      await expect(setBoardLocked('owner-secret', true, 'http://api.test')).resolves.toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('http://api.test/api/owner/lock')
    expect(calls[0]?.url).not.toContain('owner-secret')
    expect(calls[0]?.init?.method).toBe('POST')
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer owner-secret')
  })

  it('throws when the server refuses the secret', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    try {
      await expect(setBoardLocked('wrong', false, 'http://api.test')).rejects.toThrow('HTTP 404')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
