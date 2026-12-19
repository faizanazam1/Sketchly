import { describe, expect, it } from 'vitest'
import { darkShape } from './export/exportBoard'
import { nextPreference, toDarkColor } from './theme'

describe('dark theme colours', () => {
  it('turns white into a soft near-black and black into a soft near-white', () => {
    expect(toDarkColor('#ffffff')).toBe('#121212')
    expect(toDarkColor('#000000')).toBe('#ededed')
  })

  it('keeps greys grey and keeps transparent and unknown values as they are', () => {
    const [r, g, b] = [1, 3, 5].map((at) => toDarkColor('#808080').slice(at, at + 2))
    expect(r).toBe(g)
    expect(g).toBe(b)
    expect(toDarkColor('transparent')).toBe('transparent')
    expect(toDarkColor('rgb(1 2 3)')).toBe('rgb(1 2 3)')
  })

  it('keeps a colour recognisably the same hue: a red stays reddest', () => {
    const dark = toDarkColor('#e03131')
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(dark.slice(at, at + 2), 16))
    expect(r).toBeGreaterThan(g)
    expect(r).toBeGreaterThan(b)
  })

  it('maps every colour of a sticky note for a dark export, and nothing else', () => {
    const sticky = {
      id: 's',
      order: 'a0',
      kind: 'sticky' as const,
      x: 1,
      y: 2,
      width: 3,
      height: 4,
      text: 'hi',
      fontSize: 20,
      strokeColor: '#1e1e1e',
      fillColor: 'transparent',
      strokeWidth: 2,
      stickyColor: '#ffec99',
    }
    expect(darkShape(sticky)).toEqual({
      ...sticky,
      strokeColor: toDarkColor('#1e1e1e'),
      stickyColor: toDarkColor('#ffec99'),
    })
  })

  it('the switch cycles system, light, dark', () => {
    expect(nextPreference('system')).toBe('light')
    expect(nextPreference('light')).toBe('dark')
    expect(nextPreference('dark')).toBe('system')
  })
})
