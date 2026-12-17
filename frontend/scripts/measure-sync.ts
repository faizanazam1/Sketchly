/**
 * Sync delay: one Board, two copies (A and B) connected through the real WebsocketProvider.
 * A makes K Commits, paced; each one is timed from the moment A makes it to the moment B's
 * Board model lists that Shape. Both copies live in this process, so one clock measures both ends.
 *
 *   npm run measure:sync                                local server (throwaway Postgres database)
 *   SKETCHLY_API_URL=https://... npm run measure:sync   deployed service (creates a Board there)
 *
 * Settings: SYNC_CHANGES (default 500), SYNC_PACING_MS (default 10), SYNC_TIMEOUT_MS (default 60000,
 * how long to wait for stragglers after the last Commit). Local runs use the production defaults
 * for FLUSH_INTERVAL_SECONDS and COMPACTION_THRESHOLD.
 */
import { createBoard } from '../src/api'
import { deployedUrl, errorMessage, median, percentile, round, sleep, writeResult } from './lib/common'
import { connect } from './lib/clients'
import { startLocalServer } from './lib/server'

const CHANGES = Number(process.env.SYNC_CHANGES ?? 500)
const PACING_MS = Number(process.env.SYNC_PACING_MS ?? 10)
const TIMEOUT_MS = Number(process.env.SYNC_TIMEOUT_MS ?? 60_000)

interface SyncRun {
  readonly delays: readonly number[]
  readonly unobserved: number
}

/** Makes CHANGES Commits on A and records how long B takes to list each one. */
async function runSync(baseUrl: string): Promise<SyncRun> {
  const board = await createBoard(baseUrl)
  const a = await connect(baseUrl, board.editSecret)
  const b = await connect(baseUrl, board.editSecret)
  const delays: number[] = []
  const committedAt = new Map<string, number>()
  const pending = new Set<string>()
  const unsubscribe = b.model.subscribe((changedIds) => {
    const now = performance.now()
    for (const id of changedIds) {
      if (!pending.has(id) || !b.model.getShape(id)) continue
      pending.delete(id)
      delays.push(now - (committedAt.get(id) ?? now))
    }
  })
  try {
    for (let i = 0; i < CHANGES; i++) {
      const at = performance.now()
      const id = a.model.createShape({ kind: 'rectangle', x: (i % 50) * 14, y: Math.floor(i / 50) * 14, width: 10, height: 10 })
      committedAt.set(id, at)
      pending.add(id)
      if (PACING_MS > 0) await sleep(PACING_MS)
    }
    const deadline = performance.now() + TIMEOUT_MS
    while (pending.size > 0 && performance.now() < deadline) await sleep(20)
    return { delays, unobserved: pending.size }
  } finally {
    unsubscribe()
    a.close()
    b.close()
  }
}

async function main(): Promise<void> {
  const deployed = deployedUrl()
  const server = deployed ? undefined : await startLocalServer()
  const baseUrl = deployed ?? server?.baseUrl ?? ''
  const target = deployed ? 'deployed' : 'local'
  console.log(`Target: ${target} (${baseUrl}). ${CHANGES} Commits from A, paced ${PACING_MS} ms apart.`)

  let run: SyncRun
  try {
    run = await runSync(baseUrl)
  } finally {
    await server?.stop()
  }
  const { delays, unobserved } = run
  const stats = {
    observed: delays.length,
    unobserved,
    medianMs: round(median(delays)),
    p95Ms: round(percentile(delays, 95)),
    maxMs: round(Math.max(...delays)),
  }
  console.log('| Target | Commits | Median delay (ms) | p95 delay (ms) | Max (ms) |')
  console.log('|---|---:|---:|---:|---:|')
  console.log(`| ${target} | ${CHANGES} | ${stats.medianMs} | ${stats.p95Ms} | ${stats.maxMs} |`)
  if (unobserved > 0) console.log(`WARNING: ${unobserved} Commits were not seen by B within ${TIMEOUT_MS} ms.`)

  const file = writeResult(deployed ? 'sync-deployed' : 'sync', {
    target,
    baseUrl: deployed ?? 'local (throwaway server and database)',
    commits: CHANGES,
    pacingMs: PACING_MS,
    definition: 'time from A making a Commit (createShape) to B Board model listing the Shape; same process, one clock',
    ...stats,
  })
  console.log(`\nResults written to ${file}`)
  if (unobserved > 0) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(errorMessage(error))
  process.exitCode = 1
})
