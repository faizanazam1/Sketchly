import { defineConfig, devices } from '@playwright/test'

const FRONTEND_PORT = 5173
const BACKEND_PORT = 8000
const backendUrl = `http://localhost:${BACKEND_PORT}`

// The smoke test needs both apps: Vite serves the frontend and `uv run uvicorn`
// (from ../backend) serves the API. Reuse already-running servers when present.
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
      command: 'uv run uvicorn sketchly.app:app --port 8000',
      cwd: '../backend',
      url: `${backendUrl}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        CORS_ORIGINS: `http://localhost:${FRONTEND_PORT}`,
      },
      timeout: 120_000,
    },
    {
      command: `npm run dev -- --port ${FRONTEND_PORT}`,
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: !process.env.CI,
      env: {
        VITE_API_URL: backendUrl,
      },
      timeout: 120_000,
    },
  ],
})
