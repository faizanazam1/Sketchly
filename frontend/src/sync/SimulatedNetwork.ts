import * as Y from 'yjs'
import type { BoardModel } from '../board/BoardModel'

/**
 * A server-less network connecting several Board models, in simulated time.
 *
 * Model: a full mesh of DIRECTED links. Each link `from -> to` has its own settings and
 * its own connected flag. `disconnect(a, b)` and `reconnect(a, b)` act on both directions.
 *
 * - Every local Commit (any Y.Doc update not applied by this network) is sent to each
 *   peer over each connected outgoing link as an `update` message.
 * - Sending draws from the injected random source: drop, duplicate, and delay.
 *   Messages on a link with `reorder: false` are delivered in send order (no overtaking).
 * - A message sent on a disconnected link is never queued. Disconnecting a pair removes
 *   that pair's queued messages. A dropped message is lost for good.
 * - Correctness comes from resync. On `reconnect` (and `resync()`), each connected sender
 *   sends a `sync` step1 carrying its state vector. The receiver answers with a `sync` step2
 *   carrying the update the sender is missing. This is the y-protocols handshake. The
 *   step1/step2 messages go through the same lossy queue as updates.
 * - Simulated time only: nothing uses real timers. `tick(ms)` advances the clock and delivers
 *   everything due. `step()` delivers the next message. A real-time lab can call `tick` from
 *   an interval.
 *
 * `settle()` is the convergence barrier. It delivers all queued messages, in time order, with
 * no new loss. Then it runs an exact, lossless full resync over every connected pair, and
 * repeats that for as many rounds as there are peers. Afterwards, every copy connected to
 * every other copy holds the same state. Disconnected pairs are left as they are.
 */

export type PeerId = string

/** Returns a number in [0, 1). Pass a seeded source for replayable runs. */
export type RandomSource = () => number

export interface LinkSettings {
  /** Lower bound of the simulated delay, in ms (inclusive). */
  readonly minDelayMs: number
  /** Upper bound of the simulated delay, in ms (inclusive). */
  readonly maxDelayMs: number
  /** Probability in [0, 1] that a message is lost. */
  readonly dropRate: number
  /** Probability in [0, 1] that a message is delivered twice. */
  readonly duplicateRate: number
  /** Whether messages may overtake each other on this link. */
  readonly reorder: boolean
  /** Whether the link is up. Changed only through disconnect/reconnect. */
  readonly connected: boolean
}

export type LinkSettingsPatch = Partial<Omit<LinkSettings, 'connected'>>

export type MessageKind = 'update' | 'sync'

/** Only set for `kind: 'sync'`: step1 carries a state vector, step2 carries an update. */
export type SyncPhase = 'step1' | 'step2'

/** A message waiting in the queue, as seen by inspection. */
export interface InFlightMessage {
  readonly id: number
  readonly from: PeerId
  readonly to: PeerId
  /** Simulated time at which the message will be delivered. */
  readonly deliverAt: number
  /** Payload size in bytes. */
  readonly size: number
  readonly kind: MessageKind
  readonly phase?: SyncPhase
}

export type QueueListener = (queue: readonly InFlightMessage[]) => void

export interface SimulatedNetworkOptions {
  readonly random: RandomSource
  /** Settings for links created when a peer joins. Defaults: no delay, no loss, ordered, connected. */
  readonly defaultLink?: LinkSettingsPatch
}

interface Message extends InFlightMessage {
  readonly payload: Uint8Array
}

interface LinkState {
  settings: LinkSettings
  /** Last delivery time on this link. Used to keep order when reorder is false. */
  lastDeliverAt: number
}

const DEFAULT_LINK: LinkSettings = {
  minDelayMs: 0,
  maxDelayMs: 0,
  dropRate: 0,
  duplicateRate: 0,
  reorder: false,
  connected: true,
}

export class SimulatedNetwork {
  private readonly random: RandomSource
  private readonly defaults: LinkSettings
  private readonly peers = new Map<PeerId, BoardModel>()
  private readonly detachers = new Map<PeerId, () => void>()
  private readonly links = new Map<string, LinkState>()
  /** Sorted by (deliverAt, id). */
  private messages: Message[] = []
  private readonly listeners = new Set<QueueListener>()
  /** Origin for updates applied by this network. Local listeners skip these, so nothing is echoed. */
  private readonly applyOrigin = {}
  private clock = 0
  private nextId = 1

  constructor(options: SimulatedNetworkOptions) {
    this.random = options.random
    this.defaults = normalise({ ...DEFAULT_LINK, ...options.defaultLink })
  }

  /** Current simulated time in ms. */
  get now(): number {
    return this.clock
  }

  /**
   * Join a copy to the network. It is connected to every existing peer in both directions,
   * and a resync starts immediately.
   */
  addPeer(id: PeerId, model: BoardModel): void {
    if (this.peers.has(id)) throw new Error(`Peer "${id}" is already on the network`)
    for (const other of this.peers.keys()) {
      this.links.set(linkKey(id, other), { settings: this.defaults, lastDeliverAt: 0 })
      this.links.set(linkKey(other, id), { settings: this.defaults, lastDeliverAt: 0 })
    }
    this.peers.set(id, model)
    const onLocalUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === this.applyOrigin) return
      for (const other of this.peers.keys()) {
        if (other !== id) this.send(id, other, 'update', undefined, update)
      }
    }
    model.doc.on('update', onLocalUpdate)
    this.detachers.set(id, () => model.doc.off('update', onLocalUpdate))
    for (const other of this.peers.keys()) {
      if (other !== id) this.startResync(id, other)
    }
  }

  peerIds(): PeerId[] {
    return [...this.peers.keys()]
  }

  /** Read-only copy of the directed link `from -> to`. */
  link(from: PeerId, to: PeerId): LinkSettings {
    return { ...this.linkState(from, to).settings }
  }

  /** Change the settings of the directed link `from -> to`. Affects messages sent from now on. */
  setLink(from: PeerId, to: PeerId, patch: LinkSettingsPatch): void {
    const state = this.linkState(from, to)
    state.settings = normalise({ ...state.settings, ...patch })
  }

  /** Whether the directed link `from -> to` is up. */
  isConnected(from: PeerId, to: PeerId): boolean {
    return this.linkState(from, to).settings.connected
  }

  /** Take both directions of the pair down. Queued messages between them are discarded. */
  disconnect(a: PeerId, b: PeerId): void {
    this.setConnected(a, b, false)
    this.messages = this.messages.filter((m) => !(pairOf(m, a, b)))
    this.notify()
  }

  /** Bring both directions of the pair up, and resync them. */
  reconnect(a: PeerId, b: PeerId): void {
    this.setConnected(a, b, true)
    this.startResync(a, b)
    this.startResync(b, a)
  }

  /** Send a step1 on every connected directed link. Messages go through the queue. */
  resync(): void {
    for (const [key, state] of this.links) {
      if (!state.settings.connected) continue
      const [from, to] = splitKey(key)
      this.startResync(from, to)
    }
  }

  /** Deliver the next queued message, advancing the clock to its time. Returns false if the queue is empty. */
  step(): boolean {
    if (this.messages.length === 0) return false
    this.deliverNext()
    return true
  }

  /** Advance the clock by `ms`, delivering every message that becomes due. */
  tick(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`tick needs a finite, non-negative ms (got ${ms})`)
    const target = this.clock + ms
    while (this.messages.length > 0 && this.messages[0].deliverAt <= target) this.deliverNext()
    this.clock = target
  }

  /**
   * Deliver everything still queued, then run an exact, lossless full resync over every
   * connected pair, repeated once per peer so the result spreads through connected components.
   * Disconnected pairs are not touched.
   */
  settle(): void {
    while (this.messages.length > 0) this.deliverNext()
    const pairs = this.connectedPairs()
    for (let round = 0; round < this.peers.size; round++) {
      for (const [a, b] of pairs) this.exchangeLossless(a, b)
    }
  }

  /** The state vector of a peer's copy. Lets tests compare copies without reaching into the doc. */
  stateVector(id: PeerId): Uint8Array {
    const model = this.peers.get(id)
    if (!model) throw new Error(`Unknown peer "${id}"`)
    return Y.encodeStateVector(model.doc)
  }

  /** Snapshot of the queue, ordered by delivery time. Payloads are not included. */
  queue(): readonly InFlightMessage[] {
    return this.messages.map(toInFlight)
  }

  /** Called with a snapshot of the queue after every change to it. Returns the unsubscribe function. */
  subscribe(listener: QueueListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Stop observing every copy. The network can't be used afterwards. */
  dispose(): void {
    for (const detach of this.detachers.values()) detach()
    this.detachers.clear()
    this.messages = []
    this.listeners.clear()
  }

  private linkState(from: PeerId, to: PeerId): LinkState {
    const state = this.links.get(linkKey(from, to))
    if (!state) throw new Error(`Unknown link "${from}" -> "${to}"`)
    return state
  }

  private setConnected(a: PeerId, b: PeerId, connected: boolean): void {
    for (const [from, to] of [[a, b], [b, a]] as const) {
      const state = this.linkState(from, to)
      state.settings = { ...state.settings, connected }
    }
  }

  private connectedPairs(): [PeerId, PeerId][] {
    const ids = this.peerIds()
    const pairs: [PeerId, PeerId][] = []
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        if (this.isConnected(ids[i], ids[j]) && this.isConnected(ids[j], ids[i])) pairs.push([ids[i], ids[j]])
      }
    }
    return pairs
  }

  private startResync(from: PeerId, to: PeerId): void {
    const sender = this.peers.get(from)
    if (!sender) return
    this.send(from, to, 'sync', 'step1', Y.encodeStateVector(sender.doc))
  }

  /** Exact, lossless two-way sync between two copies. Used only by settle(). */
  private exchangeLossless(a: PeerId, b: PeerId): void {
    const modelA = this.peers.get(a)
    const modelB = this.peers.get(b)
    if (!modelA || !modelB) return
    const forB = Y.encodeStateAsUpdate(modelA.doc, Y.encodeStateVector(modelB.doc))
    const forA = Y.encodeStateAsUpdate(modelB.doc, Y.encodeStateVector(modelA.doc))
    Y.applyUpdate(modelB.doc, forB, this.applyOrigin)
    Y.applyUpdate(modelA.doc, forA, this.applyOrigin)
  }

  private send(
    from: PeerId,
    to: PeerId,
    kind: MessageKind,
    phase: SyncPhase | undefined,
    payload: Uint8Array,
  ): void {
    const state = this.linkState(from, to)
    if (!state.settings.connected) return
    if (this.random() < state.settings.dropRate) return
    this.enqueue(from, to, kind, phase, payload, state)
    if (this.random() < state.settings.duplicateRate) this.enqueue(from, to, kind, phase, payload, state)
  }

  private enqueue(
    from: PeerId,
    to: PeerId,
    kind: MessageKind,
    phase: SyncPhase | undefined,
    payload: Uint8Array,
    state: LinkState,
  ): void {
    const { minDelayMs, maxDelayMs, reorder } = state.settings
    const delay = minDelayMs + Math.floor(this.random() * (maxDelayMs - minDelayMs + 1))
    let deliverAt = this.clock + delay
    if (!reorder) deliverAt = Math.max(deliverAt, state.lastDeliverAt)
    state.lastDeliverAt = deliverAt
    const message: Message = {
      id: this.nextId++,
      from,
      to,
      deliverAt,
      size: payload.byteLength,
      kind,
      ...(phase ? { phase } : {}),
      payload,
    }
    const index = this.messages.findIndex((m) => compareMessages(m, message) > 0)
    if (index === -1) this.messages.push(message)
    else this.messages.splice(index, 0, message)
    this.notify()
  }

  private deliverNext(): void {
    const message = this.messages.shift()
    if (!message) return
    this.clock = Math.max(this.clock, message.deliverAt)
    this.deliver(message)
    this.notify()
  }

  private deliver(message: Message): void {
    // A link that went down while the message was in flight loses it.
    if (!this.isConnected(message.from, message.to)) return
    const receiver = this.peers.get(message.to)
    if (!receiver) return
    if (message.kind === 'update' || message.phase === 'step2') {
      Y.applyUpdate(receiver.doc, message.payload, this.applyOrigin)
      return
    }
    // step1: the sender told us its state vector. Reply with what it is missing.
    const missing = Y.encodeStateAsUpdate(receiver.doc, message.payload)
    this.send(message.to, message.from, 'sync', 'step2', missing)
  }

  private notify(): void {
    if (this.listeners.size === 0) return
    const snapshot = this.queue()
    for (const listener of this.listeners) listener(snapshot)
  }
}

function linkKey(from: PeerId, to: PeerId): string {
  return `${from}\u0000${to}`
}

function splitKey(key: string): [PeerId, PeerId] {
  const [from, to] = key.split('\u0000')
  return [from, to]
}

function pairOf(message: Message, a: PeerId, b: PeerId): boolean {
  return (message.from === a && message.to === b) || (message.from === b && message.to === a)
}

function compareMessages(a: Message, b: Message): number {
  if (a.deliverAt !== b.deliverAt) return a.deliverAt - b.deliverAt
  return a.id - b.id
}

function toInFlight(message: Message): InFlightMessage {
  const { id, from, to, deliverAt, size, kind, phase } = message
  return { id, from, to, deliverAt, size, kind, ...(phase ? { phase } : {}) }
}

function normalise(settings: LinkSettings): LinkSettings {
  const minDelayMs = Math.max(0, Math.floor(settings.minDelayMs))
  const maxDelayMs = Math.max(minDelayMs, Math.floor(settings.maxDelayMs))
  for (const [name, rate] of [
    ['dropRate', settings.dropRate],
    ['duplicateRate', settings.duplicateRate],
  ] as const) {
    if (!(rate >= 0 && rate <= 1)) throw new RangeError(`${name} must be between 0 and 1 (got ${rate})`)
  }
  return { ...settings, minDelayMs, maxDelayMs }
}
