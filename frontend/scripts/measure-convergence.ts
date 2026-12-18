/**
 * Runs the generated convergence properties (the same generators as src/board/convergence.test.ts)
 * many times in plain Node, and reports runs, failures and the peer-count distribution.
 *
 *   npm run measure:convergence
 *   CONVERGENCE_RUNS=10000 CONVERGENCE_SEED=12345 npm run measure:convergence   (defaults: 10000, random seed)
 *
 * Failures are counted, not thrown: every run executes. For the first failing run the output gives
 * its 1-based run number and the seed. Replay it with
 *   CONVERGENCE_RUNS=<run> CONVERGENCE_SEED=<seed> npm run measure:convergence
 * (the failing scenario is the last run of that replay). The run is not shrunk.
 */
import * as fc from 'fast-check'
import { isolationArbitrary, runIsolationScenario, runScenario, scenarioArbitrary, type Scenario } from '../src/board/convergenceScenario'
import { errorMessage, round, writeResult } from './lib/common'

interface PropertyReport {
  readonly property: string
  readonly runs: number
  readonly failures: number
  readonly seed: number
  readonly firstFailure: { readonly run: number; readonly message: string } | null
  readonly wallSeconds: number
  readonly peerDistribution?: Readonly<Record<string, number>>
}

const runs = Number(process.env.CONVERGENCE_RUNS ?? 10_000)
const seed = Number(process.env.CONVERGENCE_SEED ?? Math.floor(Math.random() * 0x7fffffff))

function measure<T>(property: string, arbitrary: fc.Arbitrary<T>, check: (value: T) => void, peersOf?: (value: T) => number): PropertyReport {
  let executed = 0
  let failures = 0
  let firstFailure: PropertyReport['firstFailure'] = null
  const peers: Record<string, number> = {}
  const started = performance.now()
  let runnerError: string | null = null
  try {
    fc.assert(
    fc.property(arbitrary, (value) => {
      executed++
      if (peersOf) {
        const key = String(peersOf(value))
        peers[key] = (peers[key] ?? 0) + 1
      }
      try {
        check(value)
      } catch (error) {
        failures++
        firstFailure ??= { run: executed, message: errorMessage(error) }
      }
    }),
      { numRuns: runs, seed },
    )
  } catch (error) {
    runnerError = errorMessage(error)
  }
  const wallSeconds = round((performance.now() - started) / 1000, 2)
  if (runnerError !== null) {
    // The runner itself stopped early (for example too many skipped generations). Count it as a failure.
    failures++
    firstFailure ??= { run: executed + 1, message: `runner stopped: ${runnerError}` }
  }
  return {
    property,
    runs: executed,
    failures,
    seed,
    firstFailure,
    wallSeconds,
    ...(peersOf ? { peerDistribution: peers } : {}),
  }
}

const reports = [
  measure('every copy converges and deleted Shapes stay deleted', scenarioArbitrary, (s: Scenario) => runScenario(s), (s) => s.peerCount),
  measure('undo touches only the undoing Participant\'s Commits', isolationArbitrary, runIsolationScenario),
]

const totalFailures = reports.reduce((sum, r) => sum + r.failures, 0)
const totalRuns = reports.reduce((sum, r) => sum + r.runs, 0)
const totalSeconds = round(reports.reduce((sum, r) => sum + r.wallSeconds, 0), 2)

const peers = reports[0].peerDistribution ?? {}
const peerText = Object.entries(peers)
  .sort(([a], [b]) => Number(a) - Number(b))
  .map(([count, n]) => `${count} peers: ${n}`)
  .join(', ')

console.log('| Property | Runs | Failures | Wall time (s) |')
console.log('|---|---:|---:|---:|')
for (const r of reports) console.log(`| ${r.property} | ${r.runs} | ${r.failures} | ${r.wallSeconds} |`)
console.log(`\nSeed ${seed}. Peer distribution of convergence runs: ${peerText}.`)
for (const r of reports) {
  if (r.firstFailure) console.log(`FIRST FAILURE (${r.property}) at run ${r.firstFailure.run}: ${r.firstFailure.message}`)
}

const file = writeResult('convergence', {
  runsRequested: runs,
  seed,
  totalRuns,
  totalFailures,
  totalWallSeconds: totalSeconds,
  properties: reports,
})
console.log(`\nResults written to ${file}`)
process.exitCode = totalFailures === 0 ? 0 : 1
