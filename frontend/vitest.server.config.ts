import { defineConfig } from 'vitest/config'

// Server-surface tests: Node clients against the real backend and a throwaway Postgres.
// `globalSetup` creates the database, migrates it and starts uvicorn; see tests/server/.
export default defineConfig({
  test: {
    include: ['tests/server/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['tests/server/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
})
