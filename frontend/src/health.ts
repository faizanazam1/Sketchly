import { apiBaseUrl } from './config'

export type HealthStatus = 'checking' | 'ok' | 'unreachable'

/**
 * Ask the backend whether it is up. Resolves 'ok' only for a 200 with status "ok".
 * With `timeoutMs`, a request that takes longer counts as unreachable.
 */
export async function fetchHealth(baseUrl: string = apiBaseUrl(), timeoutMs?: number): Promise<HealthStatus> {
  try {
    const signal = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs)
    const response = await fetch(`${baseUrl}/api/health`, { signal })
    if (!response.ok) {
      return 'unreachable'
    }
    const body: unknown = await response.json()
    return typeof body === 'object' && body !== null && 'status' in body && body.status === 'ok'
      ? 'ok'
      : 'unreachable'
  } catch {
    return 'unreachable'
  }
}

export interface WaitForServerOptions {
  readonly baseUrl?: string
  /** Pause between polls. Default 2 s. */
  readonly intervalMs?: number
  /** Timeout for each health request. Default 3 s. */
  readonly requestTimeoutMs?: number
  readonly signal?: AbortSignal
}

/** Poll the health endpoint until it answers 'ok'. Resolves false if aborted first. */
export async function waitForServer(options: WaitForServerOptions = {}): Promise<boolean> {
  const { baseUrl = apiBaseUrl(), intervalMs = 2000, requestTimeoutMs = 3000, signal } = options
  for (;;) {
    if (signal?.aborted) return false
    if ((await fetchHealth(baseUrl, requestTimeoutMs)) === 'ok') return true
    await sleep(intervalMs, signal)
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', finish, { once: true })
  })
}
