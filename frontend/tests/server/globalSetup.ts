/**
 * Creates a throwaway Postgres database, migrates it, starts the real backend on a free
 * port, and tears everything down after the run.
 */
import { rmSync } from 'node:fs'
import type { TestProject } from 'vitest/node'
import {
  createDatabase,
  dropDatabase,
  freePort,
  migrate,
  newDatabaseName,
  readState,
  startServer,
  stateFileFor,
  stopServer,
  withDatabase,
  writeState,
  ADMIN_DATABASE_URL,
} from './support'

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const databaseName = newDatabaseName()
  const databaseUrl = withDatabase(ADMIN_DATABASE_URL, databaseName)
  const stateFile = stateFileFor(databaseName)

  createDatabase(databaseName)
  migrate(databaseUrl)
  const port = await freePort()
  const pid = await startServer(port, databaseUrl)
  writeState(stateFile, { port, pid, databaseUrl, databaseName })
  project.provide('stateFile', stateFile)

  return async () => {
    const state = readState(stateFile)
    await stopServer(state.pid, state.port)
    dropDatabase(state.databaseName)
    rmSync(stateFile, { force: true })
  }
}
