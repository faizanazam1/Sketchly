/**
 * A throwaway local server for the measurements: a fresh Postgres database, migrated, with the
 * real backend (uvicorn) on a free port. Reuses the helpers the server-surface tests use.
 */
import { createDatabase, dropDatabase, freePort, migrate, newDatabaseName, startServer, stopServer, withDatabase, ADMIN_DATABASE_URL } from '../../tests/server/support'

export interface LocalServer {
  readonly baseUrl: string
  readonly databaseUrl: string
  readonly databaseName: string
  /** Milliseconds from spawning uvicorn to its first 200 from /api/health (excludes database setup). */
  readonly processStartMs: number
  stop(): Promise<void>
}

/**
 * Starts the backend with production defaults (FLUSH_INTERVAL_SECONDS=1, COMPACTION_THRESHOLD=500)
 * unless `overrides` says otherwise.
 */
export async function startLocalServer(overrides: Readonly<Record<string, string>> = {}): Promise<LocalServer> {
  const databaseName = newDatabaseName()
  const databaseUrl = withDatabase(ADMIN_DATABASE_URL, databaseName)
  createDatabase(databaseName)
  try {
    migrate(databaseUrl)
    const port = await freePort()
    const spawned = performance.now()
    const pid = await startServer(port, databaseUrl, {
      FLUSH_INTERVAL_SECONDS: '1',
      COMPACTION_THRESHOLD: '500',
      ...overrides,
    })
    return {
      baseUrl: `http://127.0.0.1:${port}`,
      databaseUrl,
      databaseName,
      processStartMs: Math.round(performance.now() - spawned),
      stop: async () => {
        await stopServer(pid, port)
        dropDatabase(databaseName)
      },
    }
  } catch (error) {
    dropDatabase(databaseName)
    throw error
  }
}
