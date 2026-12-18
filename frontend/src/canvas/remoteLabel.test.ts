import { describe, expect, it } from 'vitest'
import { remoteLabel } from './Renderer'

const base = { colour: '#17a2b8', cursor: null, selection: [] as readonly string[] }

describe('remote cursor label', () => {
  it('labels a Viewer as viewing', () => {
    expect(remoteLabel({ ...base, name: 'Vera', role: 'viewer' })).toBe('Vera (viewing)')
  })

  it('labels an Editor, or a remote without a role, with the name only', () => {
    expect(remoteLabel({ ...base, name: 'Ed', role: 'editor' })).toBe('Ed')
    expect(remoteLabel({ ...base, name: 'Ed' })).toBe('Ed')
  })
})
