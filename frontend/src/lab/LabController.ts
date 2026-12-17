import { BoardModel } from '../board/BoardModel'
import { SimulatedNetwork, type InFlightMessage, type LinkSettingsPatch, type PeerId } from '../sync/SimulatedNetwork'
import { seededRandom } from '../testing/random'
import { randomEdit, type EditKind } from './randomEdit'

export const MIN_PARTICIPANTS = 2
export const MAX_PARTICIPANTS = 5

/** Network conditions shared by every directed link in the lab. */
export interface LabSettings {
  readonly minDelayMs: number
  readonly maxDelayMs: number
  /** Between 0 and 1. */
  readonly dropRate: number
  /** Between 0 and 1. */
  readonly duplicateRate: number
  readonly reorder: boolean
}

export const DEFAULT_LAB_SETTINGS: LabSettings = {
  minDelayMs: 150,
  maxDelayMs: 900,
  dropRate: 0.1,
  duplicateRate: 0.05,
  reorder: true,
}

/** One simulated Participant as the page shows it. */
export interface Participant {
  readonly id: PeerId
  readonly name: string
  readonly model: BoardModel
  /** Whether the Participant is connected to the others (not disconnected by the lab). */
  readonly online: boolean
  readonly fingerprint: string
  readonly shapeCount: number
}

/** Immutable view of the lab at one moment. A new object is made after every change. */
export interface LabSnapshot {
  readonly participants: readonly Participant[]
  readonly queue: readonly InFlightMessage[]
  /** Simulated time in ms. */
  readonly now: number
  readonly settings: LabSettings
  /** True when every copy has the same fingerprint. */
  readonly converged: boolean
  /** Names of the disconnected Participants. */
  readonly offlineNames: readonly string[]
}

export interface LabOptions {
  readonly participantCount: number
  readonly seed: number
  readonly settings?: LabSettings
}

interface Member {
  readonly id: PeerId
  readonly name: string
  readonly model: BoardModel
  online: boolean
  unsubscribe: () => void
}

/**
 * The Conflict lab's logic, with no DOM and no React. It owns a set of simulated Participants
 * (each a BoardModel) joined by a SimulatedNetwork, and the actions the page offers: network
 * settings, disconnect and reconnect, random edits, settle, and simulated time.
 *
 * The page drives time with `tick(ms)` from a real-time loop. Everything else is deterministic
 * for a given seed, except Shape IDs, which come from crypto.randomUUID.
 */
export class LabController {
  readonly seed: number
  private readonly network: SimulatedNetwork
  private readonly members: Member[] = []
  private readonly editRandom: () => number
  private settings: LabSettings
  private readonly listeners = new Set<() => void>()
  private cached: LabSnapshot | null = null
  private disposed = false

  constructor(options: LabOptions) {
    const { participantCount, seed } = options
    if (!Number.isInteger(participantCount) || participantCount < MIN_PARTICIPANTS || participantCount > MAX_PARTICIPANTS) {
      throw new RangeError(`participantCount must be an integer from ${MIN_PARTICIPANTS} to ${MAX_PARTICIPANTS}`)
    }
    if (!Number.isSafeInteger(seed)) throw new RangeError(`seed must be a safe integer (got ${seed})`)
    this.seed = seed
    this.settings = validateSettings(options.settings ?? DEFAULT_LAB_SETTINGS)
    // Joining happens on instant links, so the queue starts empty; the lab's own settings apply after.
    this.network = new SimulatedNetwork({ random: seededRandom(seed) })
    this.editRandom = seededRandom(seed ^ 0x9e3779b9)
    for (let i = 1; i <= participantCount; i++) {
      const id = `p${i}`
      const model = new BoardModel()
      this.network.addPeer(id, model)
      this.members.push({ id, name: `Participant ${i}`, model, online: true, unsubscribe: () => {} })
    }
    this.network.settle()
    for (const member of this.members) {
      member.unsubscribe = member.model.subscribe(() => this.changed())
    }
    this.applyLinkSettings()
    this.network.subscribe(() => this.changed())
  }

  get participantCount(): number {
    return this.members.length
  }

  /** The current state. The same object is returned until something changes. */
  readonly snapshot = (): LabSnapshot => {
    if (this.cached === null) this.cached = this.build()
    return this.cached
  }

  /** Register a listener called after every change; returns the function that removes it. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Advance simulated time by `ms`, delivering every message that becomes due. */
  tick(ms: number): void {
    this.assertLive()
    this.network.tick(ms)
  }

  /** Deliver everything queued and resync every connected pair. Does not reconnect anyone. */
  settle(): void {
    this.assertLive()
    this.network.settle()
  }

  /** Change the network conditions. Applies to every link, for messages sent from now on. */
  setSettings(patch: Partial<LabSettings>): void {
    this.assertLive()
    this.settings = validateSettings({ ...this.settings, ...patch })
    this.applyLinkSettings()
    this.changed()
  }

  /**
   * Connect or disconnect one Participant. A pair of Participants is connected only while both
   * are online. Going online resyncs the pairs that come back up.
   */
  setOnline(id: PeerId, online: boolean): void {
    this.assertLive()
    const member = this.require(id)
    member.online = online
    for (const other of this.members) {
      if (other === member) continue
      if (!online) this.network.disconnect(id, other.id)
      else if (other.online) this.network.reconnect(id, other.id)
    }
    this.changed()
  }

  /**
   * Make `count` random Commits (or undos) across the Participants, mostly on the same few Shapes
   * so that they conflict. Returns the kind of each edit, in order.
   */
  randomEdits(count = 12): EditKind[] {
    this.assertLive()
    const kinds: EditKind[] = []
    for (let i = 0; i < count; i++) {
      const member = this.members[Math.floor(this.editRandom() * this.members.length)]
      kinds.push(randomEdit(member.model, this.editRandom))
    }
    return kinds
  }

  private build(): LabSnapshot {
    const participants = this.members.map((member) => ({
      id: member.id,
      name: member.name,
      model: member.model,
      online: member.online,
      fingerprint: member.model.fingerprint(),
      shapeCount: member.model.getShapes().length,
    }))
    const fingerprints = new Set(participants.map((participant) => participant.fingerprint))
    return {
      participants,
      queue: this.network.queue(),
      now: this.network.now,
      settings: this.settings,
      converged: fingerprints.size === 1,
      offlineNames: participants.filter((participant) => !participant.online).map((participant) => participant.name),
    }
  }

  /** Stop observing every copy. The lab can't be used afterwards. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const member of this.members) member.unsubscribe()
    this.network.dispose()
    this.listeners.clear()
  }

  private applyLinkSettings(): void {
    const patch: LinkSettingsPatch = {
      minDelayMs: this.settings.minDelayMs,
      maxDelayMs: this.settings.maxDelayMs,
      dropRate: this.settings.dropRate,
      duplicateRate: this.settings.duplicateRate,
      reorder: this.settings.reorder,
    }
    for (const from of this.members) {
      for (const to of this.members) {
        if (from !== to) this.network.setLink(from.id, to.id, patch)
      }
    }
  }

  private require(id: PeerId): Member {
    const member = this.members.find((candidate) => candidate.id === id)
    if (!member) throw new Error(`Unknown Participant "${id}"`)
    return member
  }

  private changed(): void {
    this.cached = null
    for (const listener of this.listeners) listener()
  }

  private assertLive(): void {
    if (this.disposed) throw new Error('This lab has been disposed')
  }
}

/**
 * Checks the settings. The delay range is stored as given; the network keeps the effective
 * maximum at or above the minimum, so the inputs never fight the user while typing.
 */
function validateSettings(settings: LabSettings): LabSettings {
  for (const [name, ms] of [
    ['minDelayMs', settings.minDelayMs],
    ['maxDelayMs', settings.maxDelayMs],
  ] as const) {
    if (!(Number.isFinite(ms) && ms >= 0)) throw new RangeError(`${name} must be a number of ms, 0 or more (got ${ms})`)
  }
  for (const [name, rate] of [
    ['dropRate', settings.dropRate],
    ['duplicateRate', settings.duplicateRate],
  ] as const) {
    if (!(rate >= 0 && rate <= 1)) throw new RangeError(`${name} must be between 0 and 1 (got ${rate})`)
  }
  return { ...settings }
}
