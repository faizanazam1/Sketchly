/**
 * Generated convergence tests: random Commits, undo/redo and network actions across 2-5
 * Board copies on the simulated network. After reconnecting everyone and settling, every copy
 * must list identical Shapes and have an identical state vector.
 *
 * Tickets 04, 05, 07 and 12 add operations to BOARD_OP_ARBITRARIES (and to applyBoardOp).
 *
 * Environment variables:
 *   CONVERGENCE_RUNS=<n>   number of generated scenarios (default 100)
 *   CONVERGENCE_SEED=<n>   fast-check seed to replay
 *   CONVERGENCE_PATH=<s>   fast-check path to replay (the failure message prints it)
 *
 * Replay a failure: copy the `{ seed, path }` shown in the failure message, then run
 *   CONVERGENCE_SEED=<seed> CONVERGENCE_PATH="<path>" npm test -- convergence
 * fast-check then re-runs exactly that scenario. The network's randomness and the Shape IDs
 * are both derived from the scenario, so the replay is identical.
 */
import * as Y from 'yjs'
import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { seededRandom, uuidFromRandom } from '../testing/random'
import { SimulatedNetwork, type LinkSettingsPatch } from '../sync/SimulatedNetwork'
import { BoardModel } from './BoardModel'

const MAX_PEERS = 5

/* ---------- Board operations (extension point) ---------- */

/** One Commit or history step on one copy. Later tickets add kinds here. */
export type BoardOp =
  | { readonly kind: 'createRectangle'; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  // Ticket 05: ellipses and stacking. `picks` index into the copy's current stacking order.
  | { readonly kind: 'createEllipse'; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly kind: 'bringToFront'; readonly picks: readonly number[] }
  | { readonly kind: 'sendToBack'; readonly picks: readonly number[] }
  | { readonly kind: 'undo' }
  | { readonly kind: 'redo' }
  // --- Ticket 06: freehand ---
  | { readonly kind: 'createFreehand'; readonly points: readonly (readonly [number, number, number])[] }

/** The IDs of the Shapes at the picked stacking positions, on this copy. Empty if there are none. */
function pickIds(model: BoardModel, picks: readonly number[]): string[] {
  const shapes = model.getShapes()
  if (shapes.length === 0) return []
  return [...new Set(picks.map((pick) => shapes[pick % shapes.length].id))]
}

/** Interprets a BoardOp against one copy. Add a case when you add an operation arbitrary. */
export function applyBoardOp(model: BoardModel, op: BoardOp): void {
  switch (op.kind) {
    case 'createRectangle':
      model.createShape({ kind: 'rectangle', x: op.x, y: op.y, width: op.width, height: op.height })
      return
    case 'createEllipse':
      model.createShape({ kind: 'ellipse', x: op.x, y: op.y, width: op.width, height: op.height })
      return
    case 'bringToFront':
      model.bringToFront(pickIds(model, op.picks))
      return
    case 'sendToBack':
      model.sendToBack(pickIds(model, op.picks))
      return
    case 'undo':
      model.undo()
      return
    case 'redo':
      model.redo()
      return
    // --- Ticket 06: freehand ---
    case 'createFreehand':
      model.createShape({ kind: 'freehand', points: op.points })
      return
  }
}

/**
 * EXTENSION POINT. Each entry generates one kind of BoardOp. fast-check picks among them.
 * To add an operation (for example select/move/delete in ticket 04), append an arbitrary here
 * and add its case to applyBoardOp. Keep operations expressed in the Board model's public interface.
 */
const BOARD_OP_ARBITRARIES: fc.Arbitrary<BoardOp>[] = [
  fc.record({
    kind: fc.constant('createRectangle' as const),
    x: fc.integer({ min: 0, max: 1000 }),
    y: fc.integer({ min: 0, max: 1000 }),
    width: fc.integer({ min: 1, max: 300 }),
    height: fc.integer({ min: 1, max: 300 }),
  }),
  // Ticket 05 operations.
  fc.record({
    kind: fc.constant('createEllipse' as const),
    x: fc.integer({ min: 0, max: 1000 }),
    y: fc.integer({ min: 0, max: 1000 }),
    width: fc.integer({ min: 1, max: 300 }),
    height: fc.integer({ min: 1, max: 300 }),
  }),
  fc.record({
    kind: fc.constant('bringToFront' as const),
    picks: fc.array(fc.nat({ max: 20 }), { minLength: 1, maxLength: 4 }),
  }),
  fc.record({
    kind: fc.constant('sendToBack' as const),
    picks: fc.array(fc.nat({ max: 20 }), { minLength: 1, maxLength: 4 }),
  }),
  fc.record({ kind: fc.constant('undo' as const) }),
  fc.record({ kind: fc.constant('redo' as const) }),
  // --- Ticket 06: freehand ---
  fc.record({
    kind: fc.constant('createFreehand' as const),
    points: fc.array(
      fc.tuple(
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 100 }).map((hundredths) => hundredths / 100),
      ),
      { minLength: 1, maxLength: 8 },
    ),
  }),
]

/* ---------- Network actions ---------- */

/** Peers are addressed by index; indices wrap modulo the peer count, so any value is valid. */
export type NetworkAction =
  | { readonly kind: 'tick'; readonly ms: number }
  | { readonly kind: 'step' }
  | { readonly kind: 'disconnect'; readonly a: number; readonly b: number }
  | { readonly kind: 'reconnect'; readonly a: number; readonly b: number }
  | {
      readonly kind: 'setLink'
      readonly from: number
      readonly to: number
      readonly minDelayMs: number
      readonly spreadMs: number
      readonly dropRate: number
      readonly duplicateRate: number
      readonly reorder: boolean
    }
  | { readonly kind: 'resync' }

const peerIndex = fc.nat({ max: MAX_PEERS - 1 })

const NETWORK_ACTION_ARBITRARIES: fc.Arbitrary<NetworkAction>[] = [
  fc.record({ kind: fc.constant('tick' as const), ms: fc.integer({ min: 0, max: 400 }) }),
  fc.record({ kind: fc.constant('step' as const) }),
  fc.record({ kind: fc.constant('disconnect' as const), a: peerIndex, b: peerIndex }),
  fc.record({ kind: fc.constant('reconnect' as const), a: peerIndex, b: peerIndex }),
  fc.record({
    kind: fc.constant('setLink' as const),
    from: peerIndex,
    to: peerIndex,
    minDelayMs: fc.integer({ min: 0, max: 200 }),
    spreadMs: fc.integer({ min: 0, max: 200 }),
    dropRate: fc.double({ min: 0, max: 0.8, noNaN: true }),
    duplicateRate: fc.double({ min: 0, max: 0.5, noNaN: true }),
    reorder: fc.boolean(),
  }),
  fc.record({ kind: fc.constant('resync' as const) }),
]

/* ---------- Scenarios ---------- */

type Step =
  | { readonly target: 'board'; readonly peer: number; readonly op: BoardOp }
  | { readonly target: 'network'; readonly action: NetworkAction }

interface Scenario {
  readonly peerCount: number
  /** Seeds the network's randomness and the Shape IDs. */
  readonly networkSeed: number
  readonly steps: readonly Step[]
}

const stepArbitrary: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ target: fc.constant('board' as const), peer: peerIndex, op: fc.oneof(...BOARD_OP_ARBITRARIES) }),
  fc.record({ target: fc.constant('network' as const), action: fc.oneof(...NETWORK_ACTION_ARBITRARIES) }),
)

const scenarioArbitrary: fc.Arbitrary<Scenario> = fc.record({
  peerCount: fc.integer({ min: 2, max: MAX_PEERS }),
  networkSeed: fc.integer({ min: 0, max: 0x7fffffff }),
  steps: fc.array(stepArbitrary, { minLength: 1, maxLength: 60 }),
})

function applyNetworkAction(network: SimulatedNetwork, action: NetworkAction, names: readonly string[]): void {
  const pick = (index: number) => names[index % names.length]
  switch (action.kind) {
    case 'tick':
      network.tick(action.ms)
      return
    case 'step':
      network.step()
      return
    case 'disconnect':
    case 'reconnect': {
      const a = pick(action.a)
      const b = pick(action.b)
      if (a === b) return
      if (action.kind === 'disconnect') network.disconnect(a, b)
      else network.reconnect(a, b)
      return
    }
    case 'setLink': {
      const from = pick(action.from)
      const to = pick(action.to)
      if (from === to) return
      const patch: LinkSettingsPatch = {
        minDelayMs: action.minDelayMs,
        maxDelayMs: action.minDelayMs + action.spreadMs,
        dropRate: action.dropRate,
        duplicateRate: action.duplicateRate,
        reorder: action.reorder,
      }
      network.setLink(from, to, patch)
      return
    }
    case 'resync':
      network.resync()
      return
  }
}

/** Sorted (clientId, clock) pairs, so two state vectors compare equal regardless of encoding order. */
function stateVectorEntries(network: SimulatedNetwork, name: string): [number, number][] {
  return [...Y.decodeStateVector(network.stateVector(name))].sort((x, y) => x[0] - y[0])
}

/** Every copy lists the same Shapes and has the same state vector as the first copy. */
function expectConverged(network: SimulatedNetwork, names: readonly string[], models: readonly BoardModel[]): void {
  const [firstName, ...otherNames] = names
  const [firstModel, ...otherModels] = models
  const firstOrder = firstModel.getShapes().map((shape) => shape.id)
  otherModels.forEach((model, i) => {
    expect(model.getShapes()).toEqual(firstModel.getShapes())
    // Ticket 05: the stacking order itself must be identical on every copy.
    expect(model.getShapes().map((shape) => shape.id)).toEqual(firstOrder)
    expect(stateVectorEntries(network, otherNames[i])).toEqual(stateVectorEntries(network, firstName))
  })
}

function runScenario({ peerCount, networkSeed, steps }: Scenario): void {
  const names = Array.from({ length: peerCount }, (_, i) => `p${i}`)
  // Shape IDs come from crypto.randomUUID inside BoardModel. Route them through a seeded source
  // so a replayed scenario produces the same IDs and therefore the same ordering.
  const uuidRandom = seededRandom(networkSeed ^ 0x5bd1e995)
  const uuidSpy = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => uuidFromRandom(uuidRandom) as ReturnType<Crypto['randomUUID']>)
  const network = new SimulatedNetwork({ random: seededRandom(networkSeed) })
  try {
    const models = names.map((name) => {
      const model = new BoardModel()
      network.addPeer(name, model)
      return model
    })

    for (const step of steps) {
      if (step.target === 'board') applyBoardOp(models[step.peer % peerCount], step.op)
      else applyNetworkAction(network, step.action, names)
    }

    // Heal the network: instant, lossless, ordered links. Reconnect every pair, so each
    // reconnect resyncs through the queue, then drain the queue. Without settle()'s lossless
    // shortcut, the copies must converge through the real sync messages alone.
    for (const from of names) {
      for (const to of names) {
        if (from !== to) {
          network.setLink(from, to, { minDelayMs: 0, maxDelayMs: 0, dropRate: 0, duplicateRate: 0, reorder: false })
        }
      }
    }
    for (let i = 0; i < peerCount; i++) {
      for (let j = i + 1; j < peerCount; j++) network.reconnect(names[i], names[j])
    }
    while (network.step()) {
      // drain
    }
    expectConverged(network, names, models)

    // The ticket's settle contract: deliver everything, then a full resync. Must still hold.
    network.settle()
    expectConverged(network, names, models)
  } finally {
    uuidSpy.mockRestore()
    network.dispose()
  }
}

// Vitest exposes the process environment on import.meta.env.
const env = import.meta.env
const replay = {
  ...(env.CONVERGENCE_SEED ? { seed: Number(env.CONVERGENCE_SEED) } : {}),
  ...(env.CONVERGENCE_PATH ? { path: String(env.CONVERGENCE_PATH) } : {}),
}
const numRuns = env.CONVERGENCE_RUNS ? Number(env.CONVERGENCE_RUNS) : 100

describe('convergence under random Commits and network conditions', () => {
  it('every copy lists identical Shapes after reconnecting and settling', async () => {
    await fc.assert(fc.property(scenarioArbitrary, runScenario), { numRuns, ...replay })
  }, 60_000)
})
