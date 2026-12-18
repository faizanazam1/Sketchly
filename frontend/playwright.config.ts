import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

// Ports and database name are overridable so several checkouts can run e2e at once.
const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT ?? 5173)
const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT ?? 8000)
const backendUrl = `http://localhost:${BACKEND_PORT}`

// Admin connection used to (re)create the throwaway e2e database. CI sets TEST_DATABASE_URL.
const adminDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/postgres'
const E2E_DATABASE_NAME = process.env.E2E_DATABASE_NAME ?? 'sketchly_e2e'
const e2eDatabaseUrl = new URL(adminDatabaseUrl)
e2eDatabaseUrl.pathname = `/${E2E_DATABASE_NAME}`
const databaseScript = fileURLToPath(new URL('./tests/support/database.mjs', import.meta.url))

// Vite serves the frontend. The backend is started against a freshly created and migrated
// database: recreate it, run `alembic upgrade head`, then serve. Reuse running servers locally.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: [
        `node ${databaseScript} create ${adminDatabaseUrl} ${E2E_DATABASE_NAME}`,
        'uv run alembic upgrade head',
        `uv run uvicorn sketchly.app:app --port ${BACKEND_PORT}`,
      ].join(' && '),
      cwd: '../backend',
      url: `${backendUrl}/api/health`,
      reuseExistingServer: process.env.E2E_REUSE_SERVERS === '1',
      env: {
        DATABASE_URL: e2eDatabaseUrl.toString(),
        CORS_ORIGINS: `http://localhost:${FRONTEND_PORT}`,
      },
      timeout: 120_000,
    },
    {
      command: `npm run dev -- --port ${FRONTEND_PORT}`,
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: process.env.E2E_REUSE_SERVERS === '1',
      env: {
        VITE_API_URL: backendUrl,
      },
      timeout: 120_000,
    },
  ],
})
