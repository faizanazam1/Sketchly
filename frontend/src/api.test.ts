import { describe, expect, it } from 'vitest'
import { webSocketUrl } from './api'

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
