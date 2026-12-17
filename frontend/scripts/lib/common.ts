/** Shared helpers for the measurement scripts: results files, statistics and the environment. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const SCRIPTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const FRONTEND_DIR = path.resolve(SCRIPTS_DIR, '..')
export const RESULTS_DIR = path.join(SCRIPTS_DIR, 'results')

/** Local calendar date, YYYY-MM-DD, used in result file names and README rows. */
export function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * Writes `frontend/scripts/results/<name>-<date>.json`. `name` may contain `-deployed` etc. when
 * the same measurement runs against a deployed service, so local and deployed results never clash.
 */
export function writeResult(name: string, data: Record<string, unknown>): string {
  mkdirSync(RESULTS_DIR, { recursive: true })
  const file = path.join(RESULTS_DIR, `${name}-${today()}.json`)
  writeFileSync(file, `${JSON.stringify({ measuredAt: new Date().toISOString(), commit: gitCommit(), ...data }, null, 2)}\n`)
  return file
}

export function gitCommit(): string | null {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: FRONTEND_DIR, encoding: 'utf8' }).trim()
  } catch {
    return null
  }
}

/** Deployed target, if `SKETCHLY_API_URL` is set (for example `https://sketchly-backend.onrender.com`). */
export function deployedUrl(): string | undefined {
  const value = process.env.SKETCHLY_API_URL?.trim()
  return value ? value.replace(/\/+$/, '') : undefined
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

/** Nearest-rank percentile: the smallest value with at least `p` percent of the values at or below it. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return NaN
  const sorted = [...values].sort((a, b) => a - b)
  const rank = Math.ceil((p / 100) * sorted.length)
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function round(value: number, digits = 1): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 400)
}
