import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'

/**
 * Network control without setOffline: Chromium's offline emulation does not cut an open WebSocket,
 * and it also blocks the Vite dev server a reload needs. Instead, every Board WebSocket goes through
 * page.routeWebSocket. In 'open' mode it is forwarded to the server. In 'reject' mode new sockets
 * are closed at once (server unreachable). In 'hold' mode new sockets stay open but get no server
 * replies (connecting, never connected). Existing sockets are cut by closing their routes.
 */
type Mode = 'open' | 'reject' | 'hold'

interface Network {
  mode: Mode
  routes: WebSocketRoute[]
  cut(): void
}

async function controlNetwork(page: Page): Promise<Network> {
  const network: Network = {
    mode: 'open',
    routes: [],
    cut() {
      for (const route of this.routes) route.close({ code: 1006, reason: 'network cut' })
      this.routes = []
    },
  }
  await page.routeWebSocket(/\/api\/ws/, (ws) => {
    if (network.mode === 'reject') {
      ws.close({ code: 1006, reason: 'unreachable' })
      return
    }
    network.routes.push(ws)
    if (network.mode === 'open') ws.connectToServer()
  })
  return network
}

/** Draw a rectangle with a press, drag and release on the Board canvas. */
async function drawRectangle(page: Page, offsetX = 100): Promise<void> {
  await page.keyboard.press('r')
  const canvas = page.getByTestId('board-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  const startX = box.x + offsetX
  const startY = box.y + 100
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 120, startY + 60, { steps: 5 })
  await page.mouse.up()
}

async function shapeCount(page: Page): Promise<number | undefined> {
  return page.evaluate(() => window.__sketchly?.board.getShapes().length)
}

async function createBoard(page: Page): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editLink = page.getByTestId('edit-link')
  await expect(editLink).toBeVisible()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  const href = await editLink.getAttribute('href')
  if (!href) throw new Error('edit link missing')
  return href
}

test('edits made offline survive a reload and reach another tab after reconnecting', async ({ page, browser }) => {
  const network = await controlNetwork(page)
  const editUrl = await createBoard(page)

  const otherContext = await browser.newContext()
  try {
    const other = await otherContext.newPage()
    await other.goto(editUrl)
    await expect(other.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

    // Go offline: cut the socket, refuse new ones, and block the API (the Board must load locally).
    network.mode = 'reject'
    network.cut()
    await page.route('**/api/**', (route) => route.abort())
    await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'offline')

    await drawRectangle(page)
    await expect.poll(() => shapeCount(page)).toBe(1)
    // IndexedDB commits the update asynchronously; a reload in the same few milliseconds can abort it.
    await page.waitForTimeout(500)

    // Reload while offline: the Board renders from the local copy.
    await page.reload()
    await expect.poll(() => shapeCount(page)).toBe(1)
    await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'offline')
    // The other tab never received the offline edit.
    await expect.poll(() => shapeCount(other)).toBe(0)

    // Reconnect: the sync handshake sends the offline edit and the other tab receives it.
    await page.unroute('**/api/**')
    network.mode = 'open'
    await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', { timeout: 20_000 })
    await expect.poll(() => shapeCount(other), { timeout: 20_000 }).toBe(1)
  } finally {
    await otherContext.close()
  }
})

test('the banner shows connecting, connected and offline', async ({ page }) => {
  const network = await controlNetwork(page)
  await createBoard(page)
  const status = page.getByTestId('connection-status')
  await expect(status).toHaveAttribute('data-status', 'connected')

  // Socket dropped and refused: offline.
  network.mode = 'reject'
  network.cut()
  await expect(status).toHaveAttribute('data-status', 'offline', { timeout: 5_000 })

  // Socket accepted but never answered with a session: connecting.
  network.mode = 'hold'
  await expect(status).toHaveAttribute('data-status', 'connecting', { timeout: 15_000 })
  await expect(status).not.toHaveAttribute('data-status', 'connected')

  // Back online: connected.
  network.mode = 'open'
  network.cut()
  await expect(status).toHaveAttribute('data-status', 'connected', { timeout: 20_000 })
})

test('the browser going offline shows offline straight away', async ({ page, context }) => {
  await controlNetwork(page)
  await createBoard(page)
  const status = page.getByTestId('connection-status')
  await expect(status).toHaveAttribute('data-status', 'connected')

  await context.setOffline(true)
  await expect(status).toHaveAttribute('data-status', 'offline')

  await context.setOffline(false)
  await expect(status).toHaveAttribute('data-status', 'connected', { timeout: 20_000 })
})

test('a Board with a local copy renders before the server responds', async ({ page }) => {
  const network = await controlNetwork(page)
  const editUrl = await createBoard(page)
  await drawRectangle(page)
  await expect.poll(() => shapeCount(page)).toBe(1)
  await expect.poll(async () => (await page.getByTestId('connection-status').getAttribute('data-status')) === 'connected').toBe(true)

  // Block the API and the WebSocket, then open the Board again in the same browser.
  network.mode = 'reject'
  network.cut()
  await page.route('**/api/**', (route) => route.abort())
  await page.goto(editUrl)

  await expect.poll(() => shapeCount(page)).toBe(1)
  await expect(page.getByTestId('waking-screen')).toHaveCount(0)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'offline')
})

test('with no local copy, the waking-up screen shows until the server responds', async ({ browser }) => {
  // Create the Board in one browser, then open its link in a fresh browser with no local copy.
  const creator = await browser.newContext()
  let editUrl: string
  try {
    const creatorPage = await creator.newPage()
    editUrl = await createBoard(creatorPage)
  } finally {
    await creator.close()
  }

  const fresh = await browser.newContext()
  try {
    const page = await fresh.newPage()
    await page.route('**/api/health', (route) => route.abort())
    await page.goto(editUrl)

    await expect(page.getByTestId('waking-screen')).toBeVisible()
    await expect(page.getByTestId('board-canvas')).toHaveCount(0)

    await page.unroute('**/api/health')
    await expect(page.getByTestId('waking-screen')).toHaveCount(0, { timeout: 15_000 })
    await expect(page.getByTestId('board-canvas')).toBeVisible()
    await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected', { timeout: 20_000 })
  } finally {
    await fresh.close()
  }
})
