/**
 * Generated convergence tests: random Commits, undo/redo and network actions across 2-5
 * Board copies on the simulated network. After reconnecting everyone and settling, every copy
 * must list identical Shapes and have an identical state vector. A Shape deleted by a
 * Participant must stay absent while that Participant has taken no undo or redo step since.
 *
 * A second property checks that undo touches only the undoing Participant's Commits.
 *
 * Tickets 05, 07 and 12 add operations to editOperations / BOARD_OP_ARBITRARIES (and to applyBoardOp).
 *
 * Environment variables:
 *   CONVERGENCE_RUNS=<n>      number of generated scenarios per property (default 1000)
 *   CONVERGENCE_SEED=<n>      fast-check seed to replay the convergence property
 *   CONVERGENCE_PATH=<s>      fast-check path to replay the convergence property
 *   ISOLATION_SEED=<n>       fast-check seed to replay the undo-isolation property
 *   ISOLATION_PATH=<s>       fast-check path to replay the undo-isolation property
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
import type { Style } from './types'
import type { StoredArrowEnd } from './arrows'

const MAX_PEERS = 5

/* ---------- Board operations (extension point) ---------- */

/**
 * Where an operation picks its Shapes from:
 * - `visible`: the Shapes this copy lists at that moment (may be none)
 * - `history`: every Shape ID created so far in the scenario (may be deleted or unknown to this copy)
 * - `ghost`: IDs that never existed
 */
export type TargetSource = 'visible' | 'history' | 'ghost'

/** Picks Shapes by index into the source list, modulo its length, so any pick is valid. */
export interface Target {
  readonly source: TargetSource
  readonly picks: readonly number[]
}

/** Shared by every copy in one scenario. */
export interface OpContext {
  /** Shape IDs created so far by any copy, in creation order. */
  readonly createdIds: string[]
}

/** One Commit or history step on one copy. */
export type BoardOp =
  | { readonly kind: 'createRectangle'; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | {
      readonly kind: 'transformShapes'
      readonly target: Target
      readonly dx: number
      readonly dy: number
      readonly dWidth: number
      readonly dHeight: number
    }
  | { readonly kind: 'updateShapes'; readonly target: Target; readonly props: Partial<Style> }
  | { readonly kind: 'deleteShapes'; readonly target: Target }
  // Ticket 05: ellipses and stacking. `picks` index into the copy's current stacking order.
  | { readonly kind: 'createEllipse'; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly kind: 'bringToFront'; readonly picks: readonly number[] }
  | { readonly kind: 'sendToBack'; readonly picks: readonly number[] }
  | { readonly kind: 'undo' }
  | { readonly kind: 'redo' }
  // --- Ticket 06: freehand ---
  | { readonly kind: 'createFreehand'; readonly points: readonly (readonly [number, number, number])[] }
  // --- Ticket 12: arrows. Bound ends pick their target like other operations do.
  | { readonly kind: 'createArrow'; readonly start: EndSpec; readonly end: EndSpec }
  | { readonly kind: 'setArrowEnd'; readonly arrowPick: number; readonly which: 'start' | 'end'; readonly end: EndSpec }

  // --- Ticket 07: text and sticky notes. `index` and `length` are clamped to the text on each copy. ---
  | { readonly kind: 'createText'; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly kind: 'createSticky'; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly kind: 'insertText'; readonly target: Target; readonly index: number; readonly text: string }
  | { readonly kind: 'deleteText'; readonly target: Target; readonly index: number; readonly length: number }

/** One arrow end to write: free at (x, y), or bound to a target at the attach point (ax, ay) with (x, y) as fallback. */
export interface EndSpec {
  readonly bound: boolean
  readonly target: Target
  readonly ax: number
  readonly ay: number
  readonly x: number
  readonly y: number
}

/** The IDs of the Shapes at the picked stacking positions, on this copy. Empty if there are none. */
function pickIds(model: BoardModel, picks: readonly number[]): string[] {
  const shapes = model.getShapes()
  if (shapes.length === 0) return []
  return [...new Set(picks.map((pick) => shapes[pick % shapes.length].id))]
}

function resolveTarget(model: BoardModel, target: Target, ctx: OpContext): string[] {
  const ghosts = () => target.picks.map((pick) => `ghost-${pick}`)
  if (target.source === 'ghost') return [...new Set(ghosts())]
  const pool = target.source === 'visible' ? model.getShapes().map((shape) => shape.id) : ctx.createdIds
  if (pool.length === 0) return [...new Set(ghosts())]
  return [...new Set(target.picks.map((pick) => pool[pick % pool.length]))]
}

function endOf(model: BoardModel, spec: EndSpec, ctx: OpContext): StoredArrowEnd {
  if (!spec.bound) return { type: 'free', x: spec.x, y: spec.y }
  const [shapeId] = resolveTarget(model, spec.target, ctx)
  return { type: 'bound', shapeId, ax: spec.ax, ay: spec.ay, x: spec.x, y: spec.y }
}

/**
 * Interprets a BoardOp against one copy. Returns the IDs this operation deleted on this copy
 * (only Shapes present on the copy count, so the list is exactly the effective deletes).
 */
export function applyBoardOp(model: BoardModel, op: BoardOp, ctx: OpContext): readonly string[] {
  switch (op.kind) {
    case 'createRectangle':
      ctx.createdIds.push(model.createShape({ kind: 'rectangle', x: op.x, y: op.y, width: op.width, height: op.height }))
      return []
    case 'transformShapes': {
      const changes = resolveTarget(model, op.target, ctx).map((id) => {
        const shape = model.getShape(id)
        // Absent Shapes get a dummy box; the model drops changes for them.
        return shape
          ? {
              id,
              x: shape.x + op.dx,
              y: shape.y + op.dy,
              width: Math.max(1, shape.width + op.dWidth),
              height: Math.max(1, shape.height + op.dHeight),
            }
          : { id, x: 0, y: 0, width: 1, height: 1 }
      })
      model.transformShapes(changes)
      return []
    }
    case 'updateShapes':
      model.updateShapes(resolveTarget(model, op.target, ctx), op.props)
      return []
    case 'deleteShapes': {
      const present = resolveTarget(model, op.target, ctx).filter((id) => model.getShape(id) !== undefined)
      model.deleteShapes(present)
      return present
    }
    case 'undo':
      model.undo()
      return []
    case 'redo':
      model.redo()
      return []
    // --- Ticket 05: ellipses and stacking ---
    case 'createEllipse':
      ctx.createdIds.push(model.createShape({ kind: 'ellipse', x: op.x, y: op.y, width: op.width, height: op.height }))
      return []
    case 'bringToFront':
      model.bringToFront(pickIds(model, op.picks))
      return []
    case 'sendToBack':
      model.sendToBack(pickIds(model, op.picks))
      return []
    // --- Ticket 06: freehand ---
    case 'createFreehand':
      ctx.createdIds.push(model.createShape({ kind: 'freehand', points: op.points }))
      return []
    // --- Ticket 12: arrows ---
    case 'createArrow':
      ctx.createdIds.push(model.createArrow({ start: endOf(model, op.start, ctx), end: endOf(model, op.end, ctx) }))
      return []
    case 'setArrowEnd': {
      const arrows = model.getShapes().filter((shape) => shape.kind === 'arrow')
      if (arrows.length === 0) return []
      model.setArrowEnd(arrows[op.arrowPick % arrows.length].id, op.which, endOf(model, op.end, ctx))
      return []
    }
    // --- Ticket 07: text and sticky notes ---
    case 'createText':
      ctx.createdIds.push(model.createShape({ kind: 'text', x: op.x, y: op.y, width: op.width, height: op.height }))
      return []
    case 'createSticky':
      ctx.createdIds.push(model.createShape({ kind: 'sticky', x: op.x, y: op.y, width: op.width, height: op.height }))
      return []
    case 'insertText':
      for (const id of resolveTarget(model, op.target, ctx)) model.insertText(id, op.index, op.text)
      return []
    case 'deleteText':
      for (const id of resolveTarget(model, op.target, ctx)) model.deleteText(id, op.index, op.length)
      return []
  }
}

const VISIBLE_HISTORY_GHOST = fc.constantFrom<TargetSource>('visible', 'visible', 'history', 'ghost')

/** An arrow end: free, or bound to a target chosen from `sources` (possibly deleted or never created). */
function endSpecArbitrary(sources: fc.Arbitrary<TargetSource>): fc.Arbitrary<EndSpec> {
  const unit = fc.integer({ min: 0, max: 100 }).map((n) => n / 100)
  return fc.record({
    bound: fc.boolean(),
    target: targetArbitrary(sources),
    ax: unit,
    ay: unit,
    x: fc.integer({ min: 0, max: 1000 }),
    y: fc.integer({ min: 0, max: 1000 }),
  })
}

const COLOURS = ['#e03131', '#2f9e44', '#1971c2', '#1e1e1e', 'transparent'] as const

const targetArbitrary = (sources: fc.Arbitrary<TargetSource>): fc.Arbitrary<Target> =>
  fc.record({
    source: sources,
    picks: fc.array(fc.nat({ max: 1000 }), { minLength: 1, maxLength: 3 }),
  })

/** Weighted choice. Deletes and undos are weighted up: concurrent deletes followed by undo are the interesting case. */
function weightedOneOf<T>(entries: readonly (readonly [number, fc.Arbitrary<T>])[]): fc.Arbitrary<T> {
  return fc.oneof(...entries.flatMap(([weight, arbitrary]) => Array<fc.Arbitrary<T>>(weight).fill(arbitrary)))
}

/** Edit operations (create, move/resize, restyle, delete) whose Shapes come from `sources`, with weights. */
function editOperations(sources: fc.Arbitrary<TargetSource>): (readonly [number, fc.Arbitrary<BoardOp>])[] {
  return [
    [2, fc.record({
      kind: fc.constant('createRectangle' as const),
      x: fc.integer({ min: 0, max: 1000 }),
      y: fc.integer({ min: 0, max: 1000 }),
      width: fc.integer({ min: 1, max: 300 }),
      height: fc.integer({ min: 1, max: 300 }),
    })],
    [2, fc.record({
      kind: fc.constant('transformShapes' as const),
      target: targetArbitrary(sources),
      dx: fc.integer({ min: -200, max: 200 }),
      dy: fc.integer({ min: -200, max: 200 }),
      dWidth: fc.integer({ min: -100, max: 100 }),
      dHeight: fc.integer({ min: -100, max: 100 }),
    })],
    [1, fc.record({
      kind: fc.constant('updateShapes' as const),
      target: targetArbitrary(sources),
      props: fc.oneof(
        fc.record({ strokeColor: fc.constantFrom(...COLOURS) }),
        fc.record({ fillColor: fc.constantFrom(...COLOURS) }),
        fc.record({ strokeWidth: fc.integer({ min: 1, max: 12 }) }),
      ),
    })],
    [4, fc.record({ kind: fc.constant('deleteShapes' as const), target: targetArbitrary(sources) })],
  ]
}

const HISTORY_OPERATIONS: (readonly [number, fc.Arbitrary<BoardOp>])[] = [
  [4, fc.record({ kind: fc.constant('undo' as const) })],
  [1, fc.record({ kind: fc.constant('redo' as const) })],
]

/** EXTENSION POINT. Each entry is [weight, generator of one kind of BoardOp]; fast-check picks among them. */
const BOARD_OP_ARBITRARIES: (readonly [number, fc.Arbitrary<BoardOp>])[] = [
  ...editOperations(fc.constantFrom<TargetSource>('visible', 'visible', 'history', 'ghost')),
  ...HISTORY_OPERATIONS,
  // --- Ticket 05: ellipses and stacking ---
  [1, fc.record({
    kind: fc.constant('createEllipse' as const),
    x: fc.integer({ min: 0, max: 1000 }),
    y: fc.integer({ min: 0, max: 1000 }),
    width: fc.integer({ min: 1, max: 300 }),
    height: fc.integer({ min: 1, max: 300 }),
  })],
  [1, fc.record({
    kind: fc.constant('bringToFront' as const),
    picks: fc.array(fc.nat({ max: 20 }), { minLength: 1, maxLength: 4 }),
  })],
  [1, fc.record({
    kind: fc.constant('sendToBack' as const),
    picks: fc.array(fc.nat({ max: 20 }), { minLength: 1, maxLength: 4 }),
  })],
  // --- Ticket 06: freehand ---
  [1, fc.record({
    kind: fc.constant('createFreehand' as const),
    points: fc.array(
      fc.tuple(
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 100 }).map((hundredths) => hundredths / 100),
      ),
      { minLength: 1, maxLength: 8 },
    ),
  })],
  // --- Ticket 12: arrows ---
  [2, fc.record({
    kind: fc.constant('createArrow' as const),
    start: endSpecArbitrary(VISIBLE_HISTORY_GHOST),
    end: endSpecArbitrary(VISIBLE_HISTORY_GHOST),
  })],
  [2, fc.record({
    kind: fc.constant('setArrowEnd' as const),
    arrowPick: fc.nat({ max: 20 }),
    which: fc.constantFrom('start' as const, 'end' as const),
    end: endSpecArbitrary(VISIBLE_HISTORY_GHOST),
  })],
  // --- Ticket 07: text and sticky notes ---
  [1, fc.record({
    kind: fc.constant('createText' as const),
    x: fc.integer({ min: 0, max: 1000 }),
    y: fc.integer({ min: 0, max: 1000 }),
    width: fc.integer({ min: 1, max: 300 }),
    height: fc.integer({ min: 1, max: 300 }),
  })],
  [2, fc.record({
    kind: fc.constant('createSticky' as const),
    x: fc.integer({ min: 0, max: 1000 }),
    y: fc.integer({ min: 0, max: 1000 }),
    width: fc.integer({ min: 1, max: 300 }),
    height: fc.integer({ min: 1, max: 300 }),
  })],
  [3, fc.record({
    kind: fc.constant('insertText' as const),
    target: targetArbitrary(fc.constantFrom<TargetSource>('visible', 'visible', 'history', 'ghost')),
    index: fc.nat({ max: 20 }),
    text: fc.stringMatching(/^[a-z]{1,3}$/),
  })],
  [2, fc.record({
    kind: fc.constant('deleteText' as const),
    target: targetArbitrary(fc.constantFrom<TargetSource>('visible', 'visible', 'history', 'ghost')),
    index: fc.nat({ max: 20 }),
    length: fc.nat({ max: 3 }),
  })],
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

/** [weight, generator]. Deliveries (tick, step) are weighted up so Commits do reach other copies. */
const NETWORK_ACTION_ARBITRARIES: (readonly [number, fc.Arbitrary<NetworkAction>])[] = [
  [3, fc.record({ kind: fc.constant('tick' as const), ms: fc.integer({ min: 0, max: 400 }) })],
  [3, fc.record({ kind: fc.constant('step' as const) })],
  [1, fc.record({ kind: fc.constant('disconnect' as const), a: peerIndex, b: peerIndex })],
  [1, fc.record({ kind: fc.constant('reconnect' as const), a: peerIndex, b: peerIndex })],
  [1, fc.record({
    kind: fc.constant('setLink' as const),
    from: peerIndex,
    to: peerIndex,
    minDelayMs: fc.integer({ min: 0, max: 200 }),
    spreadMs: fc.integer({ min: 0, max: 200 }),
    dropRate: fc.double({ min: 0, max: 0.8, noNaN: true }),
    duplicateRate: fc.double({ min: 0, max: 0.5, noNaN: true }),
    reorder: fc.boolean(),
  })],
  [1, fc.record({ kind: fc.constant('resync' as const) })],
]

/* ---------- Scenarios ---------- */

type Step =
  | { readonly target: 'board'; readonly peer: number; readonly op: BoardOp }
  | { readonly target: 'network'; readonly action: NetworkAction }
  /**
   * Two copies delete the same Shapes before any message is delivered between them (a concurrent
   * delete race). Copy `a` may then undo, which is the case delete-wins must survive.
   */
  | {
      readonly target: 'race'
      readonly a: number
      readonly b: number
      readonly victims: Target
      readonly undoAfter: boolean
    }

interface Scenario {
  readonly peerCount: number
  /** Seeds the network's randomness and the Shape IDs. */
  readonly networkSeed: number
  readonly steps: readonly Step[]
}

const stepArbitrary: fc.Arbitrary<Step> = weightedOneOf<Step>([
  [
    8,
    fc.record({ target: fc.constant('board' as const), peer: peerIndex, op: weightedOneOf(BOARD_OP_ARBITRARIES) }),
  ],
  [
    2,
    fc.record({ target: fc.constant('network' as const), action: weightedOneOf(NETWORK_ACTION_ARBITRARIES) }),
  ],
  [
    2,
    fc.record({
      target: fc.constant('race' as const),
      a: peerIndex,
      b: peerIndex,
      victims: targetArbitrary(fc.constant<TargetSource>('history')),
      undoAfter: fc.boolean(),
    }),
  ],
])

const scenarioArbitrary: fc.Arbitrary<Scenario> = fc.record({
  // Two copies are the most likely to race (concurrent delete, then undo), so they get extra weight.
  peerCount: weightedOneOf([
    [3, fc.constant(2)],
    [1, fc.integer({ min: 3, max: MAX_PEERS })],
  ]),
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

/**
 * Ticket 12: every arrow end either points at an existing Shape (attached) or is reported as
 * unattached with no Shape ID. Attached ends never point at an arrow.
 */
function expectArrowEndsResolved(model: BoardModel): void {
  for (const shape of model.getShapes()) {
    if (shape.kind !== 'arrow') continue
    for (const end of [shape.start, shape.end]) {
      if (end.attached) {
        const target = end.shapeId === undefined ? undefined : model.getShape(end.shapeId)
        expect(target, `arrow ${shape.id} is attached to missing Shape ${end.shapeId}`).toBeDefined()
        expect(target?.kind).not.toBe('arrow')
      } else {
        expect(end.shapeId, `unattached end of arrow ${shape.id} names a Shape`).toBeUndefined()
      }
    }
  }
}

/** Every copy lists the same Shapes and has the same state vector as the first copy. */
function expectConverged(network: SimulatedNetwork, names: readonly string[], models: readonly BoardModel[]): void {
  const [firstName, ...otherNames] = names
  const [firstModel, ...otherModels] = models
  const firstOrder = firstModel.getShapes().map((shape) => shape.id)
  for (const model of models) expectArrowEndsResolved(model)
  otherModels.forEach((model, i) => {
    expect(model.getShapes()).toEqual(firstModel.getShapes())
    // Ticket 05: the stacking order itself must be identical on every copy.
    expect(model.getShapes().map((shape) => shape.id)).toEqual(firstOrder)
    expect(stateVectorEntries(network, otherNames[i])).toEqual(stateVectorEntries(network, firstName))
  })
}

/** A Shape that a Participant deleted, with that Participant's history-step count at the time. */
interface Deletion {
  readonly id: string
  readonly peer: number
  readonly historySteps: number
}

/**
 * No resurrection: a Shape deleted by a Participant must be absent while that delete is still in
 * effect. Undo or redo by that Participant can legitimately bring its own delete back, so a
 * delete only counts while its Participant has taken no undo or redo step since (conservative,
 * and sound: the delete's tombstone is still in place).
 */
function expectNoResurrection(model: BoardModel, deletions: readonly Deletion[], historySteps: readonly number[]): void {
  for (const deletion of deletions) {
    if (historySteps[deletion.peer] !== deletion.historySteps) continue
    expect(model.getShape(deletion.id), `Shape ${deletion.id} deleted by p${deletion.peer} came back`).toBeUndefined()
  }
}

/** Runs `run` with Shape IDs drawn from a seeded source, so a replayed scenario gets the same IDs. */
function withSeededUuids<T>(seed: number, run: () => T): T {
  const uuidRandom = seededRandom(seed ^ 0x5bd1e995)
  const uuidSpy = vi
    .spyOn(crypto, 'randomUUID')
    .mockImplementation(() => uuidFromRandom(uuidRandom) as ReturnType<Crypto['randomUUID']>)
  try {
    return run()
  } finally {
    uuidSpy.mockRestore()
  }
}

function runScenario({ peerCount, networkSeed, steps }: Scenario): void {
  withSeededUuids(networkSeed, () => {
    const names = Array.from({ length: peerCount }, (_, i) => `p${i}`)
    const network = new SimulatedNetwork({ random: seededRandom(networkSeed) })
    try {
      const models = names.map((name) => {
        const model = new BoardModel()
        network.addPeer(name, model)
        return model
      })
      const ctx: OpContext = { createdIds: [] }
      const historySteps = names.map(() => 0)
      const deletions: Deletion[] = []
      const apply = (peer: number, op: BoardOp) => {
        if (op.kind === 'undo' || op.kind === 'redo') historySteps[peer]++
        for (const id of applyBoardOp(models[peer], op, ctx)) {
          deletions.push({ id, peer, historySteps: historySteps[peer] })
        }
      }

      for (const step of steps) {
        if (step.target === 'network') {
          applyNetworkAction(network, step.action, names)
        } else if (step.target === 'board') {
          apply(step.peer % peerCount, step.op)
        } else {
          const a = step.a % peerCount
          const b = step.b % peerCount
          if (a === b) continue
          apply(a, { kind: 'deleteShapes', target: step.victims })
          apply(b, { kind: 'deleteShapes', target: step.victims })
          if (step.undoAfter) apply(a, { kind: 'undo' })
        }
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
      expectNoResurrection(models[0], deletions, historySteps)

      // The ticket's settle contract: deliver everything, then a full resync. Must still hold.
      network.settle()
      expectConverged(network, names, models)
      expectNoResurrection(models[0], deletions, historySteps)
    } finally {
      network.dispose()
    }
  })
}

/* ---------- Undo isolation ---------- */

/** Two Participants, A and B. A's edits and history steps only touch Shapes A created. */
const ISOLATED_EDITS = editOperations(fc.constant<TargetSource>('history'))

interface IsolationScenario {
  readonly networkSeed: number
  readonly aSteps: readonly BoardOp[]
  readonly bSteps: readonly BoardOp[]
  readonly settleBetweenUndos: boolean
}

const isolationArbitrary: fc.Arbitrary<IsolationScenario> = fc.record({
  networkSeed: fc.integer({ min: 0, max: 0x7fffffff }),
  aSteps: fc.array(weightedOneOf([...ISOLATED_EDITS, ...HISTORY_OPERATIONS]), { maxLength: 30 }),
  bSteps: fc.array(weightedOneOf(ISOLATED_EDITS), { maxLength: 30 }),
  settleBetweenUndos: fc.boolean(),
})

/**
 * A makes Commits, sync, B makes Commits on its own Shapes, sync, then A undoes until it cannot.
 * A's undo must not touch B's Shapes: at the end every copy lists exactly B's Shapes as B left
 * them, and no Shape A created remains.
 */
function runIsolationScenario({ networkSeed, aSteps, bSteps, settleBetweenUndos }: IsolationScenario): void {
  withSeededUuids(networkSeed, () => {
    const network = new SimulatedNetwork({ random: seededRandom(networkSeed) })
    try {
      const a = new BoardModel()
      const b = new BoardModel()
      network.addPeer('a', a)
      network.addPeer('b', b)
      const aCtx: OpContext = { createdIds: [] }
      const bCtx: OpContext = { createdIds: [] }

      for (const op of aSteps) applyBoardOp(a, op, aCtx)
      network.settle()
      for (const op of bSteps) applyBoardOp(b, op, bCtx)
      network.settle()

      const bIds = new Set(bCtx.createdIds)
      const bShapesBefore = b.getShapes().filter((shape) => bIds.has(shape.id))

      let undos = 0
      while (a.canUndo()) {
        a.undo()
        if (settleBetweenUndos) network.settle()
        undos++
        expect(undos, 'undo must terminate').toBeLessThan(1000)
      }
      network.settle()

      for (const copy of [a, b]) {
        expect(copy.getShapes()).toEqual(bShapesBefore)
        for (const id of aCtx.createdIds) expect(copy.getShape(id)).toBeUndefined()
      }
    } finally {
      network.dispose()
    }
  })
}

/* ---------- Properties ---------- */

// Vitest exposes the process environment on import.meta.env.
const env = import.meta.env
const replay = {
  ...(env.CONVERGENCE_SEED ? { seed: Number(env.CONVERGENCE_SEED) } : {}),
  ...(env.CONVERGENCE_PATH ? { path: String(env.CONVERGENCE_PATH) } : {}),
}
const isolationReplay = {
  ...(env.ISOLATION_SEED ? { seed: Number(env.ISOLATION_SEED) } : {}),
  ...(env.ISOLATION_PATH ? { path: String(env.ISOLATION_PATH) } : {}),
}
const numRuns = env.CONVERGENCE_RUNS ? Number(env.CONVERGENCE_RUNS) : 1000

describe('convergence under random Commits and network conditions', () => {
  it('every copy lists identical Shapes after reconnecting and settling, and deleted Shapes stay deleted', async () => {
    await fc.assert(fc.property(scenarioArbitrary, runScenario), { numRuns, ...replay })
  }, 60_000)
})

describe('undo touches only the undoing Participant\'s Commits', () => {
  it('A undoing everything leaves B\'s Shapes exactly as B left them', async () => {
    await fc.assert(fc.property(isolationArbitrary, runIsolationScenario), { numRuns, ...isolationReplay })
  }, 60_000)
})
