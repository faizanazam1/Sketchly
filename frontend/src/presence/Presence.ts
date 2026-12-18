import type { Awareness } from 'y-protocols/awareness'
import { MAX_NAME_LENGTH, type Identity } from './identity'
import {
  PREVIEW_HEARTBEAT_MS,
  isPreviewFresh,
  nextPreviewExpiry,
  parsePreview,
  type Preview,
  type PreviewBody,
} from './preview'

export type Role = 'editor' | 'viewer'

/** A position in Board coordinates. */
export interface Point {
  readonly x: number
  readonly y: number
}

/** What one Participant publishes through awareness. */
export interface PresenceState {
  readonly name: string
  readonly colour: string
  readonly role: Role
  readonly cursor: Point | null
  readonly selection: readonly string[]
  /** An in-progress gesture (see `preview.ts`). Absent when the Participant is not drawing or dragging. */
  readonly preview?: Preview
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
  const state: PresenceState = { name, colour, role, cursor: parsedCursor, selection: [...selection] }
  if (preview === undefined) return state
  // A malformed Preview makes the whole state malformed: nothing from that Participant is shown.
  const parsed = parsePreview(preview)
  return parsed === null ? null : { ...state, preview: parsed }
}

export interface PresenceOptions {
  readonly identity: Identity
  readonly role: Role
  readonly throttleMs?: number
}

/** The Presence a remote Participant is last known to publish, and when this tab received it. */
interface PreviewSeen {
  readonly seq: number
  /** This tab's clock when the Preview's sequence number last changed. Remote clocks are not used. */
  readonly receivedAt: number
}

function withoutPreview(remote: RemotePresence): RemotePresence {
  return {
    clientId: remote.clientId,
    name: remote.name,
    colour: remote.colour,
    role: remote.role,
    cursor: remote.cursor,
    selection: remote.selection,
  }
}

/**
 * This Participant's Presence over an awareness instance. Local changes are published through
 * awareness, throttled to about 30 Hz with a leading and a trailing update. Remote states are
 * read from awareness, own state excluded, and malformed ones ignored.
 *
 * A Preview (an in-progress gesture) is published with the same throttle, and while it is set it is
 * republished at least every PREVIEW_HEARTBEAT_MS. Clearing it publishes at once. Receivers hide a
 * remote Preview that has not changed for PREVIEW_TTL_MS on their own clock.
 */
export class Presence {
  private local: PresenceState
  private readonly throttleMs: number
  private lastEmit = Number.NEGATIVE_INFINITY
  private timer: ReturnType<typeof setTimeout> | null = null
  private dirty = false
  private paused = false
  private previewBody: PreviewBody | null = null
  private previewSeq = 0
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private expiry: ReturnType<typeof setTimeout> | null = null
  private previewSeen = new Map<number, PreviewSeen>()
  private parsedRemotes: readonly RemotePresence[] = []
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

  /**
   * The remote Participants, in client ID order. A remote Preview that is no longer fresh is
   * left out. The same array is returned until something changes.
   */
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

  /**
   * Publish the Preview of the gesture in progress (throttled), or clear it with null. Clearing is
   * published at once, so the Commit that replaces the Preview is seen with it.
   */
  setPreview(body: PreviewBody | null): void {
    if (body === null) {
      if (this.previewBody === null) return
      this.previewBody = null
      this.stopHeartbeat()
      if (this.timer !== null) clearTimeout(this.timer)
      this.timer = null
      this.emit()
      return
    }
    this.previewBody = body
    if (this.heartbeat === null) {
      this.heartbeat = setInterval(() => this.emit(), PREVIEW_HEARTBEAT_MS)
    }
    this.touch()
  }

  /**
   * Test seam: while paused nothing is published, heartbeats included, so a Preview published
   * before the pause goes stale on other Participants' screens. Resuming publishes the current state.
   */
  pausePublishing(paused: boolean): void {
    if (paused === this.paused) return
    this.paused = paused
    if (!paused) this.emit()
  }

  /** Remove this Participant's presence from everyone else's view. */
  destroy(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.stopHeartbeat()
    if (this.expiry !== null) clearTimeout(this.expiry)
    this.expiry = null
    this.previewBody = null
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

  private stopHeartbeat(): void {
    if (this.heartbeat !== null) clearInterval(this.heartbeat)
    this.heartbeat = null
  }

  private emit(): void {
    if (this.paused) {
      this.dirty = true
      return
    }
    this.dirty = false
    this.lastEmit = Date.now()
    this.awareness.setLocalState(this.wireState())
  }

  /** The local state with the Preview, if any. Every publish gets a new sequence number. */
  private wireState(): PresenceState {
    if (this.previewBody === null) return this.local
    this.previewSeq += 1
    const preview: Preview = { ...this.previewBody, seq: this.previewSeq }
    return { ...this.local, preview }
  }

  private readonly refreshRemotes = (): void => {
    const now = Date.now()
    const parsed: RemotePresence[] = []
    const previewing = new Set<number>()
    for (const [clientId, value] of this.awareness.getStates()) {
      if (clientId === this.awareness.clientID) continue
      const state = parsePresenceState(value)
      if (state === null) continue
      parsed.push({ ...state, clientId })
      if (state.preview) {
        previewing.add(clientId)
        const seen = this.previewSeen.get(clientId)
        if (!seen || seen.seq !== state.preview.seq) this.previewSeen.set(clientId, { seq: state.preview.seq, receivedAt: now })
      }
    }
    for (const clientId of this.previewSeen.keys()) {
      if (!previewing.has(clientId)) this.previewSeen.delete(clientId)
    }
    parsed.sort((a, b) => a.clientId - b.clientId)
    this.parsedRemotes = parsed
    this.publishRemotes(now)
  }

  /** Hide the remote Previews that have gone stale, then tell the listeners. */
  private publishRemotes(now: number): void {
    this.remoteStates = this.parsedRemotes.map((remote) => {
      if (!remote.preview) return remote
      const seen = this.previewSeen.get(remote.clientId)
      return seen && isPreviewFresh(seen.receivedAt, now) ? remote : withoutPreview(remote)
    })
    this.scheduleExpiry(now)
    for (const listener of this.listeners) listener(this.remoteStates)
  }

  /** Wake up when the next remote Preview goes stale, so its ghost is erased even if nothing else changes. */
  private scheduleExpiry(now: number): void {
    if (this.expiry !== null) clearTimeout(this.expiry)
    this.expiry = null
    const wait = nextPreviewExpiry(
      [...this.previewSeen.values()].map((seen) => seen.receivedAt),
      now,
    )
    if (wait === null) return
    this.expiry = setTimeout(() => {
      this.expiry = null
      this.publishRemotes(Date.now())
    }, wait)
  }
}
