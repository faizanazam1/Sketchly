/**
 * Helpers for the server-surface tests. Shared by the global setup (which starts and
 * stops the real app) and by the tests (which restart it to prove state reloads from
 * Postgres).
 */
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const FRONTEND_DIR = path.resolve(HERE, '../..')
export const BACKEND_DIR = path.resolve(FRONTEND_DIR, '../backend')
const DATABASE_SCRIPT = path.resolve(FRONTEND_DIR, 'tests/support/database.mjs')

export const ADMIN_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/postgres'

export interface ServerState {
  readonly port: number
  readonly pid: number
  readonly databaseUrl: string
  readonly databaseName: string
}

export function serverBaseUrl(state: ServerState): string {
  return `http://127.0.0.1:${state.port}`
}

export function withDatabase(url: string, name: string): string {
  const parsed = new URL(url)
  parsed.pathname = `/${name}`
  return parsed.toString()
}

export function createDatabase(name: string): void {
  execFileSync('node', [DATABASE_SCRIPT, 'create', ADMIN_DATABASE_URL, name], { stdio: 'inherit' })
}

export function dropDatabase(name: string): void {
  execFileSync('node', [DATABASE_SCRIPT, 'drop', ADMIN_DATABASE_URL, name], { stdio: 'inherit' })
}

export function migrate(databaseUrl: string): void {
  execFileSync('uv', ['run', 'alembic', 'upgrade', 'head'], {
    cwd: BACKEND_DIR,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  })
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.unref()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      if (typeof address === 'object' && address !== null) {
        const port = address.port
        probe.close(() => resolve(port))
      } else {
        reject(new Error('no port'))
      }
    })
  })
}

/** Small thresholds so compaction and batched flushes happen within a test. */
export const TEST_SERVER_ENV: Readonly<Record<string, string>> = {
  COMPACTION_THRESHOLD: '20',
  FLUSH_INTERVAL_SECONDS: '0.05',
}

/**
 * Start uvicorn for the backend on `port`, against `databaseUrl`. `overrides` replace
 * the test defaults in TEST_SERVER_ENV. Returns its process group leader PID.
 */
export async function startServer(
  port: number,
  databaseUrl: string,
  overrides: Readonly<Record<string, string>> = {},
): Promise<number> {
  const child = spawn(
    'uv',
    ['run', 'uvicorn', 'sketchly.app:app', '--host', '127.0.0.1', '--port', String(port)],
    {
      cwd: BACKEND_DIR,
      detached: true,
      env: {
        ...process.env,
        ...TEST_SERVER_ENV,
        ...overrides,
        DATABASE_URL: databaseUrl,
        CORS_ORIGINS: 'http://localhost:5173',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  )
  const pid = child.pid
  if (pid === undefined) throw new Error('uvicorn did not start')
  child.unref()
  await waitForHealth(port)
  return pid
}

/** Stop the server process group (uv and uvicorn) and wait until the port is closed. */
export async function stopServer(pid: number, port: number): Promise<void> {
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    // Already gone.
  }
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (!(await isPortOpen(port))) return
    await delay(100)
  }
  throw new Error(`server on port ${port} did not stop`)
}

export function writeState(file: string, state: ServerState): void {
  writeFileSync(file, JSON.stringify(state))
}

export function readState(file: string): ServerState {
  return JSON.parse(readFileSync(file, 'utf8')) as ServerState
}

/** A state file for this run, so a restart from inside a test worker can find the server. */
export function stateFileFor(databaseName: string): string {
  return path.join(os.tmpdir(), `sketchly-server-tests-${databaseName}.json`)
}

export function newDatabaseName(): string {
  return `sketchly_server_test_${randomUUID().replaceAll('-', '').slice(0, 12)}`
}

export async function restartServer(stateFile: string): Promise<ServerState> {
  const current = readState(stateFile)
  await stopServer(current.pid, current.port)
  const pid = await startServer(current.port, current.databaseUrl)
  const next = { ...current, pid }
  writeState(stateFile, next)
  return next
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isPortOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

async function waitForHealth(port: number): Promise<void> {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`)
      if (response.ok) return
    } catch {
      // Not listening yet.
    }
    await delay(200)
  }
  throw new Error(`server on port ${port} did not become healthy`)
}
