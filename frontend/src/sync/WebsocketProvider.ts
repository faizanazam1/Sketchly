import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness'
import * as syncProtocol from 'y-protocols/sync'
import type * as Y from 'yjs'
import type { SessionInfo } from './messages'
import type { DisconnectReason } from './disconnect'

export type { SessionInfo } from './messages'

export type ProviderStatus = 'connecting' | 'connected' | 'offline'

/** Why the server refused an update from this tab. */
export type RefusalReason = 'viewer' | 'locked' | 'too_large'

/** Server control messages (text frames), see docs/implementation.md. */
export type ControlMessage =
  | { readonly type: 'lock'; readonly locked: boolean }
  | { readonly type: 'refused'; readonly reason: RefusalReason }
  | { readonly type: 'overLimit'; readonly overLimit: boolean }
  | { readonly type: 'disconnect'; readonly reason: DisconnectReason }

export interface ProviderEvents {
  status: ProviderStatus
  session: SessionInfo
  control: ControlMessage
  /** The server answered our sync request; the copy now has everything the server had. */
  synced: undefined
  /** The server closed with a terminal code (4400-4499); reconnection has stopped. */
  closed: { readonly code: number; readonly reason: string }
}

export type ProviderEventName = keyof ProviderEvents

export interface WebsocketProviderOptions {
  /** The `/api/ws` URL. The secret is never part of it. */
  readonly url: string
  /** Link secret: sent as the first message after the socket opens. */
  readonly secret: string
  /**
   * A random ID this browser's tabs share, sent with the auth message. The server uses it to keep a
   * browser the Owner removed from joining again. Optional: without it, removal only disconnects.
   */
  readonly browserId?: string
  readonly doc: Y.Doc
  /** Override the WebSocket implementation (tests use Node's global WebSocket). */
  readonly WebSocketImpl?: typeof WebSocket
  readonly minBackoffMs?: number
  readonly maxBackoffMs?: number
  /** How often the client pings while connected. Default 20 s. */
  readonly heartbeatIntervalMs?: number
  /** How long after a ping any message must arrive before the socket is treated as dead. Default 10 s. */
  readonly heartbeatTimeoutMs?: number
}

const MESSAGE_SYNC = 0
const MESSAGE_AWARENESS = 1
const MIN_TERMINAL_CODE = 4400
const MAX_TERMINAL_CODE = 4499
/** Close code the client uses for a socket it gave up on (not a terminal code, so it reconnects). */
const HEARTBEAT_TIMEOUT_CLOSE_CODE = 4000

type Listener<K extends ProviderEventName> = (payload: ProviderEvents[K]) => void
type AnyListener = (payload: never) => void

/**
 * Thin sync provider: y-protocols sync over one WebSocket per Board.
 * Auth is the first message; nothing else is sent before the server's session message.
 * Local updates are sent as they happen while connected; on every (re)connect the sync
 * handshake sends whatever the server is missing, so offline edits are never lost.
 */
export class WebsocketProvider {
  private readonly doc: Y.Doc
  /** Presence for this Board: local state is sent, remote states are applied. Owned by the provider. */
  readonly awareness: Awareness
  private readonly url: string
  private readonly secret: string
  private readonly browserId: string | undefined
  private readonly WebSocketImpl: typeof WebSocket
  private readonly minBackoffMs: number
  private readonly maxBackoffMs: number
  private readonly heartbeatIntervalMs: number
  private readonly heartbeatTimeoutMs: number
  private readonly listeners = new Map<ProviderEventName, Set<AnyListener>>()
  private socket: WebSocket | null = null
  private session: SessionInfo | null = null
  private currentStatus: ProviderStatus = 'connecting'
  private synced = false
  private syncWaiters: Array<() => void> = []
  private attempts = 0
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private stopped = false
  private frozenState = false
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private pongDeadline: ReturnType<typeof setTimeout> | null = null

  constructor(options: WebsocketProviderOptions) {
    this.doc = options.doc
    this.url = options.url
    this.secret = options.secret
    this.browserId = options.browserId
    this.WebSocketImpl = options.WebSocketImpl ?? WebSocket
    this.minBackoffMs = options.minBackoffMs ?? 500
    this.maxBackoffMs = options.maxBackoffMs ?? 10_000
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 20_000
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 10_000
    this.awareness = new Awareness(this.doc)
    this.doc.on('update', this.handleLocalUpdate)
    this.awareness.on('update', this.handleAwarenessUpdate)
    this.connect()
  }

  get status(): ProviderStatus {
    return this.currentStatus
  }

  get sessionInfo(): SessionInfo | null {
    return this.session
  }

  /**
   * True once the server has refused an update from this tab. A frozen provider never sends local
   * changes again, applies no sync messages, and does not reconnect, so refused changes cannot reach
   * the Board. Presence and control messages still flow.
   */
  get frozen(): boolean {
    return this.frozenState
  }

  /** Stop sending local changes and applying sync messages (see `frozen`). Idempotent. */
  freeze(): void {
    if (this.frozenState || this.stopped) return
    this.frozenState = true
    this.doc.off('update', this.handleLocalUpdate)
  }

  /** Subscribe to an event; returns the function that unsubscribes. */
  on<K extends ProviderEventName>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    const registered = listener as AnyListener
    set.add(registered)
    return () => {
      set.delete(registered)
    }
  }

  /** Resolves once the server has answered the current connection's sync request. */
  whenSynced(): Promise<void> {
    if (this.synced) return Promise.resolve()
    return new Promise((resolve) => this.syncWaiters.push(resolve))
  }

  /** Close the socket and stop reconnecting. */
  destroy(): void {
    // Remove this Participant's presence first, while the socket can still carry the removal.
    removeAwarenessStates(this.awareness, [this.awareness.clientID], 'destroy')
    this.awareness.off('update', this.handleAwarenessUpdate)
    this.awareness.destroy()
    this.stopped = true
    this.doc.off('update', this.handleLocalUpdate)
    if (this.retryTimer !== null) clearTimeout(this.retryTimer)
    this.retryTimer = null
    this.stopHeartbeat()
    const socket = this.socket
    this.socket = null
    socket?.close(1000, 'client closed')
    this.setStatus('offline')
  }

  private connect(): void {
    if (this.stopped) return
    const socket = new this.WebSocketImpl(this.url)
    socket.binaryType = 'arraybuffer'
    this.socket = socket
    this.synced = false
    this.setStatus('connecting')
    socket.onopen = () => {
      this.attempts = 0
      // Auth first: this is the only thing sent before the session message.
      socket.send(JSON.stringify({ type: 'auth', secret: this.secret, browser: this.browserId }))
    }
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) return
      this.noteAlive()
      this.handleMessage(event.data)
    }
    socket.onclose = (event: CloseEvent) => {
      if (this.socket !== socket) return
      this.socket = null
      this.session = null
      this.stopHeartbeat()
      this.setStatus('offline')
      if (this.stopped) return
      if (event.code >= MIN_TERMINAL_CODE && event.code <= MAX_TERMINAL_CODE) {
        this.stopped = true
        this.doc.off('update', this.handleLocalUpdate)
        this.emit('closed', { code: event.code, reason: event.reason })
        return
      }
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect(): void {
    if (this.frozenState) return
    const delay = Math.min(this.maxBackoffMs, this.minBackoffMs * 2 ** this.attempts)
    this.attempts += 1
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      this.connect()
    }, delay)
  }

  private handleMessage(data: unknown): void {
    if (typeof data === 'string') {
      this.handleControl(data)
      return
    }
    if (!(data instanceof ArrayBuffer)) return
    const bytes = new Uint8Array(data)
    const decoder = decoding.createDecoder(bytes)
    const messageType = decoding.readVarUint(decoder)
    // A frozen copy must not merge anything from the Board: its state may hold refused changes.
    if (messageType === MESSAGE_SYNC && !this.frozenState) {
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MESSAGE_SYNC)
      const syncType = syncProtocol.readSyncMessage(decoder, encoder, this.doc, this)
      if (syncType === syncProtocol.messageYjsSyncStep2) this.markSynced()
      if (encoding.length(encoder) > 1) this.sendBytes(encoding.toUint8Array(encoder))
    } else if (messageType === MESSAGE_AWARENESS) {
      applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(decoder), this)
    }
  }

  private handleControl(text: string): void {
    let message: unknown
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    if (typeof message !== 'object' || message === null || !('type' in message)) return
    if (message.type === 'session') {
      const info: Record<string, unknown> = message
      this.session = {
        boardId: String(info.boardId),
        role: info.role === 'viewer' ? 'viewer' : 'editor',
        owner: info.owner === true,
        locked: info.locked === true,
        overLimit: info.overLimit === true,
      }
      this.setStatus('connected')
      this.emit('session', this.session)
      this.sendSyncStep1()
      this.sendLocalAwareness()
      this.startHeartbeat()
      return
    }
    if (message.type === 'pong') return
    // The first refusal freezes the copy before anyone hears about it.
    if (message.type === 'refused') this.freeze()
    this.emit('control', message as ControlMessage)
  }

  /** Ping every interval once connected; the first ping starts a timeout that any message cancels. */
  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.heartbeatTimer = setInterval(() => this.sendPing(), this.heartbeatIntervalMs)
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) clearInterval(this.heartbeatTimer)
    this.heartbeatTimer = null
    this.noteAlive()
  }

  private sendPing(): void {
    const socket = this.socket
    if (!socket || socket.readyState !== this.WebSocketImpl.OPEN) return
    socket.send(JSON.stringify({ type: 'ping' }))
    this.pongDeadline ??= setTimeout(() => this.declareDead(), this.heartbeatTimeoutMs)
  }

  /** Any message from the server proves the connection is alive. */
  private noteAlive(): void {
    if (this.pongDeadline !== null) clearTimeout(this.pongDeadline)
    this.pongDeadline = null
  }

  /** No message after a ping: close the socket and reconnect as for any dropped connection. */
  private declareDead(): void {
    const socket = this.socket
    if (!socket) return
    this.stopHeartbeat()
    this.socket = null
    this.session = null
    socket.close(HEARTBEAT_TIMEOUT_CLOSE_CODE, 'heartbeat timeout')
    this.setStatus('offline')
    if (!this.stopped) this.scheduleReconnect()
  }

  private sendSyncStep1(): void {
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, MESSAGE_SYNC)
    syncProtocol.writeSyncStep1(encoder, this.doc)
    this.sendBytes(encoding.toUint8Array(encoder))
  }

  /** On every (re)connect, send the full local presence state so the server and others have it. */
  private sendLocalAwareness(): void {
    if (this.awareness.getLocalState() === null) return
    this.sendAwareness([this.awareness.clientID])
  }

  private readonly handleAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    if (origin === this || this.session === null) return
    const changed = [...changes.added, ...changes.updated, ...changes.removed]
    if (!changed.includes(this.awareness.clientID)) return
    this.sendAwareness([this.awareness.clientID])
  }

  private sendAwareness(clients: number[]): void {
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS)
    encoding.writeVarUint8Array(encoder, encodeAwarenessUpdate(this.awareness, clients))
    this.sendBytes(encoding.toUint8Array(encoder))
  }

  private readonly handleLocalUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin === this || this.session === null) return
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, MESSAGE_SYNC)
    syncProtocol.writeUpdate(encoder, update)
    this.sendBytes(encoding.toUint8Array(encoder))
  }

  private sendBytes(bytes: Uint8Array): void {
    const socket = this.socket
    if (socket && socket.readyState === this.WebSocketImpl.OPEN) socket.send(bytes)
  }

  private markSynced(): void {
    this.synced = true
    const waiters = this.syncWaiters
    this.syncWaiters = []
    for (const resolve of waiters) resolve()
    this.emit('synced', undefined)
  }

  private setStatus(status: ProviderStatus): void {
    if (this.currentStatus === status) return
    this.currentStatus = status
    this.emit('status', status)
  }

  private emit<K extends ProviderEventName>(event: K, payload: ProviderEvents[K]): void {
    const set = this.listeners.get(event)
    if (!set) return
    for (const listener of set) (listener as Listener<K>)(payload)
  }
}
