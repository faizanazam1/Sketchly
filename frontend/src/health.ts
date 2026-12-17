import { apiBaseUrl } from './config'

export type HealthStatus = 'checking' | 'ok' | 'unreachable'

/** Ask the backend whether it is up. Resolves 'ok' only for a 200 with status "ok". */
export async function fetchHealth(baseUrl: string = apiBaseUrl()): Promise<HealthStatus> {
  try {
    const response = await fetch(`${baseUrl}/api/health`)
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
