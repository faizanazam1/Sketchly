import {
  test as base,
  expect,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type WebSocketRoute,
} from '@playwright/test'

export { expect }
export type { Page, WebSocketRoute }

/** A display name and colour as the Board page stores them under `sketchly.identity`. */
export interface TestIdentity {
  readonly name: string
  readonly colour: string
}

export const DEFAULT_IDENTITY: TestIdentity = { name: 'Tester', colour: '#e4572e' }

const IDENTITY_KEY = 'sketchly.identity'

/**
 * Store `identity` in every page of `context` before the app runs, unless one is already stored.
 * A null identity stores nothing, so the name prompt appears.
 */
export async function pinIdentity(context: BrowserContext, identity: TestIdentity | null): Promise<void> {
  if (identity === null) return
  await context.addInitScript(
    ([key, value]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
    },
    [IDENTITY_KEY, JSON.stringify(identity)] as const,
  )
}

/**
 * Playwright test with a stored identity in every browser context, including contexts made with
 * `browser.newContext()` inside a test, so the name prompt does not block tests about the Board.
 * Use `test.use({ identity: null })` to see the prompt instead.
 */
export const test = base.extend<{ identity: TestIdentity | null; identityForNewContexts: void }>({
  identity: [DEFAULT_IDENTITY, { option: true }],
  identityForNewContexts: [
    async ({ browser, identity }, apply) => {
      const original = browser.newContext.bind(browser)
      browser.newContext = async (options?: BrowserContextOptions) => {
        const context = await original(options)
        await pinIdentity(context, identity)
        return context
      }
      try {
        await apply()
      } finally {
        browser.newContext = original
      }
    },
    { auto: true },
  ],
})
