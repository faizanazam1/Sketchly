import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness'
import { Presence, PRESENCE_THROTTLE_MS, parsePresenceState, type PresenceState } from './Presence'
import { pickColour, PALETTE, loadIdentity, saveIdentity, normaliseName, IDENTITY_STORAGE_KEY } from './identity'
import { PREVIEW_HEARTBEAT_MS, PREVIEW_TTL_MS, type PreviewBody } from './preview'

const alice = { name: 'Alice', colour: '#e4572e' }
const bob = { name: 'Bob', colour: '#17a2b8' }

/** Two awareness instances wired together: every local change on one is applied on the other. */
function pair(): [Awareness, Awareness, () => void] {
  const a = new Awareness(new Y.Doc())
  const b = new Awareness(new Y.Doc())
  const link = (from: Awareness, to: Awareness) =>
    from.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin === 'link') return
      applyAwarenessUpdate(to, encodeAwarenessUpdate(from, [...added, ...updated, ...removed]), 'link')
    })
  link(a, b)
  link(b, a)
  return [a, b, () => {
    a.destroy()
    b.destroy()
  }]
}

describe('Presence throttling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function countUpdates(awareness: Awareness): () => number {
    let count = 0
    // Count local publishes only: updates applied from the other side arrive with the 'link' origin.
    awareness.on('update', (_changes: unknown, origin: unknown) => {
      if (origin !== 'link') count += 1
    })
    return () => count
  }

  it('publishes the first change at once and at most once per interval after that', () => {
    const [a, b, done] = pair()
    const presence = new Presence(a, { identity: alice, role: 'editor' })
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    const sent = countUpdates(a)
    const before = sent()

    presence.setCursor({ x: 1, y: 1 })
    expect(sent()).toBe(before + 1)

    for (let i = 2; i <= 20; i++) presence.setCursor({ x: i, y: i })
    expect(sent()).toBe(before + 1)

    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    expect(sent()).toBe(before + 2)
    // The trailing publish carries the latest value, not an intermediate one.
    const other = new Presence(b, { identity: bob, role: 'viewer' })
    expect(other.remotes()[0]?.cursor).toEqual({ x: 20, y: 20 })

    vi.advanceTimersByTime(10 * PRESENCE_THROTTLE_MS)
    expect(sent()).toBe(before + 2)
    presence.destroy()
    other.destroy()
    done()
  })

  it('stays under 30 Hz during a long steady stream of moves', () => {
    const [a, , done] = pair()
    const presence = new Presence(a, { identity: alice, role: 'editor' })
    const sent = countUpdates(a)
    const start = sent()
    for (let t = 0; t < 1000; t += 5) {
      presence.setCursor({ x: t, y: t })
      vi.advanceTimersByTime(5)
    }
    const perSecond = sent() - start
    expect(perSecond).toBeGreaterThan(20)
    expect(perSecond).toBeLessThanOrEqual(31)
    presence.destroy()
    done()
  })
})

describe('Presence between two Participants', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('each side sees the other, never itself, and removal on destroy clears the remote state', () => {
    const [a, b, done] = pair()
    const first = new Presence(a, { identity: alice, role: 'editor' })
    const second = new Presence(b, { identity: bob, role: 'viewer' })

    expect(second.remotes().map((r) => r.name)).toEqual(['Alice'])
    expect(first.remotes().map((r) => r.name)).toEqual(['Bob'])
    expect(first.remotes().some((r) => r.clientId === a.clientID)).toBe(false)

    first.setCursor({ x: 40, y: 50 })
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    first.setSelection(['shape-1'])
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    expect(second.remotes()[0]).toMatchObject({
      name: 'Alice',
      colour: '#e4572e',
      role: 'editor',
      cursor: { x: 40, y: 50 },
      selection: ['shape-1'],
    })

    const seen: number[] = []
    second.subscribe((remotes) => seen.push(remotes.length))
    first.destroy()
    expect(second.remotes()).toEqual([])
    expect(seen.at(-1)).toBe(0)
    second.destroy()
    done()
  })

  it('reports identity and role changes to the other side', () => {
    const [a, b, done] = pair()
    const first = new Presence(a, { identity: alice, role: 'editor' })
    const second = new Presence(b, { identity: bob, role: 'viewer' })
    first.setIdentity({ name: 'Alicia', colour: '#7b4fb3' })
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    first.setRole('viewer')
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    expect(second.remotes()[0]).toMatchObject({ name: 'Alicia', colour: '#7b4fb3', role: 'viewer' })
    first.destroy()
    second.destroy()
    done()
  })

  it('ignores malformed remote states', () => {
    const [a, b, done] = pair()
    const observer = new Presence(b, { identity: bob, role: 'editor' })
    a.setLocalState({ name: 'Mallory', colour: 'red', role: 'editor', cursor: null, selection: [] })
    a.setLocalState({ name: 'Eve', colour: '#00ff00', role: 'owner', cursor: null, selection: [] })
    a.setLocalState({ name: 'Trent', colour: '#00ff00', role: 'editor', cursor: { x: 'left', y: 0 }, selection: [] })
    a.setLocalState({ name: 'Zed', colour: '#00ff00', role: 'editor', cursor: null, selection: [1] })
    a.setLocalState('not an object' as unknown as Record<string, unknown>)
    expect(observer.remotes()).toEqual([])
    observer.destroy()
    done()
  })
})

describe('parsePresenceState', () => {
  const valid: PresenceState = {
    name: 'Ada',
    colour: '#abcdef',
    role: 'viewer',
    cursor: { x: -3.5, y: 0 },
    selection: ['a', 'b'],
  }

  it('accepts a well-formed state, with or without a preview', () => {
    expect(parsePresenceState(valid)).toEqual(valid)
    const preview = { kind: 'stroke', seq: 3, strokeWidth: 2, points: [[1, 2, 0.5]] }
    expect(parsePresenceState({ ...valid, cursor: null, preview })).toMatchObject({
      cursor: null,
      preview,
    })
  })

  it.each([
    ['null', null],
    ['an array', []],
    ['an empty name', { ...valid, name: '   ' }],
    ['a name that is too long', { ...valid, name: 'x'.repeat(41) }],
    ['a colour that is not hex', { ...valid, colour: 'blue' }],
    ['an unknown role', { ...valid, role: 'owner' }],
    ['a non-finite cursor', { ...valid, cursor: { x: Number.NaN, y: 1 } }],
    ['a cursor missing a coordinate', { ...valid, cursor: { x: 1 } }],
    ['a selection with non-strings', { ...valid, selection: ['a', 3] }],
    ['a preview that is not an object', { ...valid, preview: 'stroke' }],
    ['a preview with malformed points', { ...valid, preview: { kind: 'stroke', seq: 1, strokeWidth: 2, points: [[1]] } }],
  ])('rejects %s', (_label, value) => {
    expect(parsePresenceState(value)).toBeNull()
  })
})

describe('identity storage', () => {
  it('round-trips a saved identity and rejects stored junk', () => {
    const storage = new Map<string, string>()
    const fake = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
    } as unknown as Storage

    expect(loadIdentity(fake)).toBeNull()
    saveIdentity({ name: 'Ada', colour: PALETTE[2] ?? '' }, fake)
    expect(loadIdentity(fake)).toEqual({ name: 'Ada', colour: PALETTE[2] })

    storage.set(IDENTITY_STORAGE_KEY, '{"name":"Ada","colour":"not-in-palette"}')
    expect(loadIdentity(fake)).toBeNull()
    storage.set(IDENTITY_STORAGE_KEY, 'not json')
    expect(loadIdentity(fake)).toBeNull()
  })

  it('normalises names and picks colours from the palette', () => {
    expect(normaliseName('  Ada  ')).toBe('Ada')
    expect(normaliseName('   ')).toBeNull()
    expect(PALETTE).toContain(pickColour(() => 0.999))
    expect(pickColour(() => 0)).toBe(PALETTE[0])
  })
})

describe('Presence previews', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const stroke = (x: number): PreviewBody => ({ kind: 'stroke', strokeWidth: 2, points: [[x, 0, 0.5]] })

  it('shows a Preview to the others, and clears it at once rather than after the throttle', () => {
    const [a, b, done] = pair()
    const drawer = new Presence(a, { identity: alice, role: 'editor' })
    const viewer = new Presence(b, { identity: bob, role: 'editor' })

    drawer.setPreview(stroke(1))
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    expect(viewer.remotes()[0]?.preview).toMatchObject({ kind: 'stroke', points: [[1, 0, 0.5]] })

    // A change inside the throttle window is still pending when the gesture ends.
    drawer.setPreview(stroke(2))
    drawer.setPreview(null)
    expect(viewer.remotes()[0]?.preview).toBeUndefined()
    vi.advanceTimersByTime(10 * PRESENCE_THROTTLE_MS)
    expect(viewer.remotes()[0]?.preview).toBeUndefined()

    drawer.destroy()
    viewer.destroy()
    done()
  })

  it('republishes a Preview every second while it is set, with a new sequence number each time', () => {
    const [a, b, done] = pair()
    const drawer = new Presence(a, { identity: alice, role: 'editor' })
    const viewer = new Presence(b, { identity: bob, role: 'editor' })

    drawer.setPreview(stroke(1))
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    const first = viewer.remotes()[0]?.preview?.seq
    expect(first).toBeDefined()

    vi.advanceTimersByTime(PREVIEW_HEARTBEAT_MS)
    expect(viewer.remotes()[0]?.preview?.seq).toBe((first ?? 0) + 1)
    vi.advanceTimersByTime(3 * PREVIEW_HEARTBEAT_MS)
    expect(viewer.remotes()[0]?.preview?.seq).toBe((first ?? 0) + 4)

    drawer.setPreview(null)
    const stopped = viewer.remotes()[0]?.preview
    expect(stopped).toBeUndefined()
    vi.advanceTimersByTime(5 * PREVIEW_HEARTBEAT_MS)
    expect(viewer.remotes()[0]?.preview).toBeUndefined()

    drawer.destroy()
    viewer.destroy()
    done()
  })

  it('keeps a refreshed Preview visible for as long as it is refreshed', () => {
    const [a, b, done] = pair()
    const drawer = new Presence(a, { identity: alice, role: 'editor' })
    const viewer = new Presence(b, { identity: bob, role: 'editor' })

    drawer.setPreview(stroke(1))
    vi.advanceTimersByTime(3 * PREVIEW_TTL_MS)
    expect(viewer.remotes()[0]?.preview).toBeDefined()

    drawer.destroy()
    viewer.destroy()
    done()
  })

  it('hides a Preview that is not refreshed for about five seconds, on the receiver clock', () => {
    const [a, b, done] = pair()
    const drawer = new Presence(a, { identity: alice, role: 'editor' })
    const viewer = new Presence(b, { identity: bob, role: 'editor' })
    const hidden: boolean[] = []
    viewer.subscribe((remotes) => hidden.push(remotes[0]?.preview === undefined))

    drawer.setPreview(stroke(1))
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    // Freeze the drawer: its Preview goes stale without any further update.
    drawer.pausePublishing(true)
    const received = Date.now()

    vi.advanceTimersByTime(PREVIEW_TTL_MS - 1)
    expect(viewer.remotes()[0]?.preview).toBeDefined()

    vi.advanceTimersByTime(1)
    expect(viewer.remotes()[0]?.preview).toBeUndefined()
    expect(viewer.remotes()[0]?.cursor).toBeNull()
    expect(Date.now() - received).toBe(PREVIEW_TTL_MS)
    expect(hidden.at(-1)).toBe(true)

    // The drawer's presence itself is still there; it is only the Preview that is hidden.
    expect(viewer.remotes().map((r) => r.name)).toEqual(['Alice'])

    drawer.destroy()
    viewer.destroy()
    done()
  })

  it('shows the Preview again when the drawer publishes once more', () => {
    const [a, b, done] = pair()
    const drawer = new Presence(a, { identity: alice, role: 'editor' })
    const viewer = new Presence(b, { identity: bob, role: 'editor' })

    drawer.setPreview(stroke(1))
    vi.advanceTimersByTime(PRESENCE_THROTTLE_MS)
    drawer.pausePublishing(true)
    vi.advanceTimersByTime(PREVIEW_TTL_MS)
    expect(viewer.remotes()[0]?.preview).toBeUndefined()

    drawer.pausePublishing(false)
    expect(viewer.remotes()[0]?.preview).toBeDefined()

    drawer.destroy()
    viewer.destroy()
    done()
  })
})
