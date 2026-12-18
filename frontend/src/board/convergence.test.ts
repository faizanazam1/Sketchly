/**
 * Generated convergence tests: random Commits, undo/redo and network actions across 2-5
 * Board copies on the simulated network. After reconnecting everyone and settling, every copy
 * must list identical Shapes and have an identical state vector. A Shape deleted by a
 * Participant must stay absent while that Participant has taken no undo or redo step since.
 *
 * A second property checks that undo touches only the undoing Participant's Commits.
 *
 * The generators and runners live in convergenceScenario.ts (shared with the measurement script).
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
import * as fc from 'fast-check'
import { describe, it } from 'vitest'
import { isolationArbitrary, runIsolationScenario, runScenario, scenarioArbitrary } from './convergenceScenario'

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
