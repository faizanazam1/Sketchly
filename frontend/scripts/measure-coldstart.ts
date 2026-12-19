/**
 * Cold start: how long a request takes to get a 200 from /api/health.
 *
 *   SKETCHLY_API_URL=https://sketchly-backend.onrender.com npm run measure:coldstart
 *
 * Deployed mode (SKETCHLY_API_URL set): run it only after the Render free service has been idle for
 * more than 15 minutes, so the first request really finds it asleep. The script sends the first request
 * at once, polls until one returns 200, and reports the time from that first request to the first 200.
 * Render holds the first request to a sleeping service open while it wakes, then answers 200, so a
 * first 200 alone does not mean the service was awake. The service counts as warm when the whole
 * measurement took under WARM_MS; then the number is not a cold start and the run should be repeated
 * after an idle period.
 *
 * Local mode (no SKETCHLY_API_URL): starts a fresh local server and reports the time from spawning
 * uvicorn to its first 200. That is a local process start, not a cold start, and is labelled as such.
 */
import { deployedUrl, errorMessage, round, sleep, writeResult } from './lib/common'
import { startLocalServer } from './lib/server'

const DEADLINE_MS = 10 * 60_000
const REQUEST_TIMEOUT_MS = 150_000
/** A warm service answers /api/health well within this; a waking one takes tens of seconds. */
const WARM_MS = 3_000

interface Attempt {
  readonly atMs: number
  readonly status: number | 'error'
  readonly detail?: string
}

async function probe(url: string): Promise<Attempt['status']> {
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  await response.body?.cancel()
  return response.status
}

async function measureDeployed(baseUrl: string) {
  const url = `${baseUrl}/api/health`
  const started = performance.now()
  const attempts: Attempt[] = []
  while (performance.now() - started < DEADLINE_MS) {
    const sentAt = performance.now()
    try {
      const status = await probe(url)
      attempts.push({ atMs: round(sentAt - started, 0), status })
      if (status === 200) {
        const elapsed = round(performance.now() - started, 0)
        return { elapsedMs: elapsed, firstResponse: attempts[0], attempts }
      }
    } catch (error) {
      attempts.push({ atMs: round(sentAt - started, 0), status: 'error', detail: errorMessage(error) })
    }
    await sleep(1000)
  }
  throw new Error(`no 200 from ${url} within ${DEADLINE_MS / 1000} s; attempts: ${JSON.stringify(attempts.slice(-5))}`)
}

async function main(): Promise<void> {
  const deployed = deployedUrl()
  if (deployed) {
    console.log(`Cold start of ${deployed}/api/health (send the first request now; the service must have been idle >15 min).`)
    const result = await measureDeployed(deployed)
    const warm = result.elapsedMs < WARM_MS
    console.log('| Target | Cold start to 200 (ms) | Requests sent | First response |')
    console.log('|---|---:|---:|---|')
    console.log(`| deployed | ${result.elapsedMs} | ${result.attempts.length} | ${result.firstResponse.status}${warm ? ' (warm: not a cold start, repeat after 15 min idle)' : ' (asleep)'} |`)
    const file = writeResult('coldstart-deployed', {
      target: 'deployed',
      baseUrl: deployed,
      coldStartMs: result.elapsedMs,
      wasWarm: warm,
      requestsSent: result.attempts.length,
      attempts: result.attempts,
      note: `Time from the first request to the first 200 from /api/health. Run only after more than 15 minutes idle. Counted as warm (not a cold start) under ${WARM_MS} ms.`,
    })
    console.log(`\nResults written to ${file}`)
    if (warm) process.exitCode = 1
    return
  }

  console.log('SKETCHLY_API_URL is not set: smoke test against a fresh local server (local process start, not a cold start).')
  const server = await startLocalServer()
  const elapsed = server.processStartMs
  try {
    const status = await probe(`${server.baseUrl}/api/health`)
    console.log('| Target | Local process start to first 200 (ms) | Status |')
    console.log('|---|---:|---:|')
    console.log(`| local (smoke test, not a cold start) | ${elapsed} | ${status} |`)
    const file = writeResult('coldstart-local', {
      target: 'local',
      measures: 'time from spawning a fresh local uvicorn process to its first 200 from /api/health (database creation and migration excluded); not a Render cold start',
      processStartMs: elapsed,
      status,
    })
    console.log(`\nResults written to ${file}`)
  } finally {
    await server.stop()
  }
}

main().catch((error: unknown) => {
  console.error(errorMessage(error))
  process.exitCode = 1
})
