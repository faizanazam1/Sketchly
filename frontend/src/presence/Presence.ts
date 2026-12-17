import type { Awareness } from 'y-protocols/awareness'
import { MAX_NAME_LENGTH, type Identity } from './identity'

export type Role = 'editor' | 'viewer'

/** A position in Board coordinates. */
export interface Point {
  readonly x: number
  readonly y: number
}

/**
 * An in-progress action other Participants should see (a stroke, a dragged Shape). Filled in by
 * the preview ticket; here it is only carried and checked to be an object.
 */
export type PresencePreview = Readonly<Record<string, unknown>>

/** What one Participant publishes through awareness. */
export interface PresenceState {
  readonly name: string
  readonly colour: string
  readonly role: Role
  readonly cursor: Point | null
  readonly selection: readonly string[]
  readonly preview?: PresencePreview
}

export interface RemotePresence extends PresenceState {
  /** The awareness client ID: one per Doc, so one per tab. */
  readonly clientId: number
}

/** About 30 Hz. */
export const PRESENCE_THROTTLE_MS = 33

const COLOUR_PATTERN = /^#[0-9a-fA-F]{6}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePoint(value: unknown): Point | null {
  if (!isRecord(value)) return null
  const { x, y } = value
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x, y }
}

/** A remote state if it has the right shape; null for anything malformed. */
export function parsePresenceState(value: unknown): PresenceState | null {
  if (!isRecord(value)) return null
  const { name, colour, role, cursor, selection, preview } = value
  if (typeof name !== 'string' || name.trim().length === 0 || name.length > MAX_NAME_LENGTH) return null
  if (typeof colour !== 'string' || !COLOUR_PATTERN.test(colour)) return null
  if (role !== 'editor' && role !== 'viewer') return null
  let parsedCursor: Point | null = null
  if (cursor !== null) {
    parsedCursor = parsePoint(cursor)
    if (parsedCursor === null) return null
  }
  if (!Array.isArray(selection) || !selection.every((id) => typeof id === 'string')) return null
  if (preview !== undefined && !isRecord(preview)) return null
  const state: PresenceState = { name, colour, role, cursor: parsedCursor, selection: [...selection] }
  return preview === undefined ? state : { ...state, preview }
}

export interface PresenceOptions {
  readonly identity: Identity
  readonly role: Role
  readonly throttleMs?: number
}

/**
 * This Participant's Presence over an awareness instance. Local changes are published through
 * awareness, throttled to about 30 Hz with a leading and a trailing update. Remote states are
 * read from awareness, own state excluded, and malformed ones ignored.
 */
export class Presence {
  private local: PresenceState
  private readonly throttleMs: number
  private lastEmit = Number.NEGATIVE_INFINITY
  private timer: ReturnType<typeof setTimeout> | null = null
  private dirty = false
  private remoteStates: readonly RemotePresence[] = []
  private readonly listeners = new Set<(remotes: readonly RemotePresence[]) => void>()

  constructor(
    private readonly awareness: Awareness,
    options: PresenceOptions,
  ) {
    this.throttleMs = options.throttleMs ?? PRESENCE_THROTTLE_MS
    this.local = {
      name: options.identity.name,
      colour: options.identity.colour,
      role: options.role,
      cursor: null,
      selection: [],
    }
    this.awareness.on('change', this.refreshRemotes)
    this.emit()
    this.refreshRemotes()
  }

  /** The remote Participants, in client ID order. The same array is returned until something changes. */
  remotes(): readonly RemotePresence[] {
    return this.remoteStates
  }

  /** Called with the new remote list on every change; returns the function that unsubscribes. */
  subscribe(listener: (remotes: readonly RemotePresence[]) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setIdentity(identity: Identity): void {
    this.local = { ...this.local, name: identity.name, colour: identity.colour }
    this.touch()
  }

  setRole(role: Role): void {
    if (this.local.role === role) return
    this.local = { ...this.local, role }
    this.touch()
  }

  setCursor(cursor: Point | null): void {
    this.local = { ...this.local, cursor: cursor === null ? null : { x: cursor.x, y: cursor.y } }
    this.touch()
  }

  setSelection(ids: readonly string[]): void {
    this.local = { ...this.local, selection: [...ids] }
    this.touch()
  }

  /** Remove this Participant's presence from everyone else's view. */
  destroy(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.awareness.off('change', this.refreshRemotes)
    this.listeners.clear()
    this.awareness.setLocalState(null)
  }

  /** Publish now if the throttle allows, otherwise schedule one trailing publish. */
  private touch(): void {
    const wait = this.lastEmit + this.throttleMs - Date.now()
    if (this.timer === null && wait <= 0) {
      this.emit()
      return
    }
    this.dirty = true
    if (this.timer === null) {
      this.timer = setTimeout(() => {
        this.timer = null
        if (this.dirty) this.emit()
      }, Math.max(0, wait))
    }
  }

  private emit(): void {
    this.dirty = false
    this.lastEmit = Date.now()
    this.awareness.setLocalState(this.local)
  }

  private readonly refreshRemotes = (): void => {
    const next: RemotePresence[] = []
    for (const [clientId, value] of this.awareness.getStates()) {
      if (clientId === this.awareness.clientID) continue
      const state = parsePresenceState(value)
      if (state !== null) next.push({ ...state, clientId })
    }
    next.sort((a, b) => a.clientId - b.clientId)
    this.remoteStates = next
    for (const listener of this.listeners) listener(next)
  }
}
