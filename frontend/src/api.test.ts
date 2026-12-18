import { describe, expect, it, vi } from 'vitest'
import { deleteBoard, replaceLink, setBoardLocked, setLinkExpiry, webSocketUrl } from './api'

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

describe('Owner actions', () => {
  function stubFetch(body: unknown, status = 200) {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return new Response(body === undefined ? null : JSON.stringify(body), { status })
    })
    return calls
  }

  it('replaces a link and resolves to the new secret, with the Owner secret only in the header', async () => {
    const calls = stubFetch({ secret: 'new-edit' })
    try {
      await expect(replaceLink('owner-secret', 'edit', 'http://api.test')).resolves.toBe('new-edit')
    } finally {
      vi.unstubAllGlobals()
    }
    expect(calls[0]?.url).toBe('http://api.test/api/owner/links/edit/replace')
    expect(calls[0]?.init?.method).toBe('POST')
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer owner-secret')
    expect(calls[0]?.init?.body).toBeUndefined()
  })

  it('sets a link expiry with the days in the body (null for never)', async () => {
    const calls = stubFetch({ expiresAt: null })
    try {
      await expect(setLinkExpiry('owner-secret', 'view', null, 'http://api.test')).resolves.toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
    expect(calls[0]?.url).toBe('http://api.test/api/owner/links/view/expiry')
    expect(calls[0]?.init?.method).toBe('PUT')
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ days: null })
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer owner-secret')
  })

  it('deletes the Board with the Owner secret in the header', async () => {
    const calls = stubFetch(undefined, 204)
    try {
      await deleteBoard('owner-secret', 'http://api.test')
    } finally {
      vi.unstubAllGlobals()
    }
    expect(calls[0]?.url).toBe('http://api.test/api/owner/board')
    expect(calls[0]?.init?.method).toBe('DELETE')
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer owner-secret')
  })

  it('throws when the Owner action is refused', async () => {
    stubFetch({ detail: 'Not Found' }, 404)
    try {
      await expect(deleteBoard('wrong', 'http://api.test')).rejects.toThrow('HTTP 404')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
