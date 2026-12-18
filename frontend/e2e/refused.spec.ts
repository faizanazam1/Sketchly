import { readFile, stat } from 'node:fs/promises'
import type { Download } from '@playwright/test'
import { expect, test, type Page, type WebSocketRoute } from './fixtures'
import { createBoard, shapeCount } from './support'

/**
 * Network control for one Participant's page. Every Board WebSocket goes through page.routeWebSocket:
 * in 'open' mode it is forwarded to the server, in 'reject' mode new sockets are closed at once, and
 * cut() closes the sockets it has forwarded. Together with context.setOffline this is an offline tab.
 */
type Mode = 'open' | 'reject'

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
    ws.connectToServer()
  })
  return network
}

async function openConnected(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
}

async function openOwnerMenu(page: Page): Promise<void> {
  if ((await page.getByTestId('owner-menu-panel').count()) === 0) {
    await page.getByTestId('owner-menu-toggle').click()
  }
  await expect(page.getByTestId('owner-menu-panel')).toBeVisible()
}

/** Draw a rectangle with a press, drag and release on the Board canvas, offset from the top-left. */
async function drawRectangle(page: Page, offsetX: number): Promise<void> {
  await page.keyboard.press('r')
  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  const startX = box.x + offsetX
  const startY = box.y + 100
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 120, startY + 60, { steps: 5 })
  await page.mouse.up()
}

/** Save a download to a file and return its size. */
async function downloadSize(download: Download): Promise<number> {
  const path = await download.path()
  if (!path) throw new Error('download has no file')
  return (await stat(path)).size
}

const OFFLINE_RECTANGLE_OFFSET = 360

test('offline edits refused after the Owner locks are offered as a download, discarded, and stay gone after unlock', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const ownerPage = await ownerContext.newPage()
  const editorContext = await browser.newContext()
  const editorPage = await editorContext.newPage()
  try {
    const network = await controlNetwork(editorPage)
    const editUrl = await createBoard(ownerPage)
    await openConnected(editorPage, editUrl)
    await drawRectangle(editorPage, 100)
    await expect.poll(() => shapeCount(ownerPage)).toBe(1)

    // The editor goes offline and draws. Nothing reaches the server.
    network.mode = 'reject'
    network.cut()
    await editorContext.setOffline(true)
    await expect(editorPage.getByTestId('connection-status')).toHaveAttribute('data-status', 'offline')
    await drawRectangle(editorPage, OFFLINE_RECTANGLE_OFFSET)
    await expect.poll(() => shapeCount(editorPage)).toBe(2)
    expect(await shapeCount(ownerPage)).toBe(1)

    // Meanwhile the Owner locks the Board.
    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('owner-lock-toggle').click()
    await expect(ownerPage.getByTestId('locked-indicator')).toBeVisible()

    // The editor comes back: its offline edit is sent and refused.
    network.mode = 'open'
    await editorContext.setOffline(false)
    const notice = editorPage.getByTestId('refused-notice')
    await expect(notice).toContainText('locked')
    await expect(notice).toContainText('your changes were not saved')
    await expect(editorPage.getByTestId('tool-rectangle')).toBeDisabled()
    expect(await shapeCount(ownerPage)).toBe(1)

    // Download my version, as PNG and as SVG: the whole local copy, including the offline rectangle.
    const [png] = await Promise.all([
      editorPage.waitForEvent('download'),
      editorPage.getByRole('button', { name: 'Download my version (PNG)' }).click(),
    ])
    expect(png.suggestedFilename()).toMatch(/\.png$/)
    expect(await downloadSize(png)).toBeGreaterThan(0)

    const [svg] = await Promise.all([
      editorPage.waitForEvent('download'),
      editorPage.getByRole('button', { name: 'Download my version (SVG)' }).click(),
    ])
    expect(svg.suggestedFilename()).toMatch(/\.svg$/)
    const svgText = await readFile(await svg.path(), 'utf8')
    // The white background, then one rectangle per Shape: the offline one is in the file.
    expect(svgText.match(/<rect /g)).toHaveLength(3)

    // Discard: the local copy matches the server's again.
    await editorPage.getByTestId('discard-my-changes').click()
    await expect(editorPage.getByTestId('refused-notice')).toHaveCount(0)
    await expect.poll(() => shapeCount(editorPage)).toBe(1)
    await expect(editorPage.getByTestId('locked-indicator')).toBeVisible()

    // A reload shows the same thing: the offline edit is gone.
    await editorPage.reload()
    await expect(editorPage.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
    await expect.poll(() => shapeCount(editorPage)).toBe(1)

    // The Owner unlocks. The refused edit never comes back, in the editor or the Owner's tab.
    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('owner-lock-toggle').click()
    await expect(editorPage.getByTestId('locked-indicator')).toHaveCount(0)
    await expect(editorPage.getByTestId('tool-rectangle')).toBeEnabled()
    await expect.poll(() => shapeCount(editorPage)).toBe(1)
    expect(await shapeCount(ownerPage)).toBe(1)
    await expect(editorPage.getByTestId('refused-notice')).toHaveCount(0)
  } finally {
    await ownerContext.close()
    await editorContext.close()
  }
})

test('refused edits never come back after a reload without Discard, even once the Owner unlocks', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const ownerPage = await ownerContext.newPage()
  const editorContext = await browser.newContext()
  const editorPage = await editorContext.newPage()
  try {
    const network = await controlNetwork(editorPage)
    const editUrl = await createBoard(ownerPage)
    await openConnected(editorPage, editUrl)
    await drawRectangle(editorPage, 100)
    await expect.poll(() => shapeCount(ownerPage)).toBe(1)

    network.mode = 'reject'
    network.cut()
    await editorContext.setOffline(true)
    await expect(editorPage.getByTestId('connection-status')).toHaveAttribute('data-status', 'offline')
    await drawRectangle(editorPage, OFFLINE_RECTANGLE_OFFSET)
    await expect.poll(() => shapeCount(editorPage)).toBe(2)

    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('owner-lock-toggle').click()
    await expect(ownerPage.getByTestId('locked-indicator')).toBeVisible()

    network.mode = 'open'
    await editorContext.setOffline(false)
    await expect(editorPage.getByTestId('refused-notice')).toContainText('locked')

    // The Owner unlocks first, then the editor reloads without pressing Discard.
    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('owner-lock-toggle').click()
    await expect(ownerPage.getByTestId('locked-indicator')).toHaveCount(0)
    await editorPage.reload()
    await expect(editorPage.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
    await expect(editorPage.getByTestId('tool-rectangle')).toBeEnabled()
    await expect.poll(() => shapeCount(editorPage)).toBe(1)
    // Give any resent update time to arrive: the Owner's tab must still have only the first rectangle.
    await editorPage.waitForTimeout(1000)
    expect(await shapeCount(ownerPage)).toBe(1)
    expect(await shapeCount(editorPage)).toBe(1)
  } finally {
    await ownerContext.close()
    await editorContext.close()
  }
})

test('a link replaced while connected: the notice offers downloads, and the local copy is gone after a reload', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const ownerPage = await ownerContext.newPage()
  const editorContext = await browser.newContext()
  const editorPage = await editorContext.newPage()
  try {
    const oldEditUrl = await createBoard(ownerPage)
    await ownerPage.evaluate(() => {
      window.__sketchly?.board.createShape({ kind: 'rectangle', x: 100, y: 100, width: 120, height: 60 })
    })
    await openConnected(editorPage, oldEditUrl)
    await expect.poll(() => shapeCount(editorPage)).toBe(1)
    await expect.poll(() => editorPage.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0)

    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('replace-edit-link').click()
    await expect(ownerPage.getByTestId('replaced-link')).toBeVisible()

    // The editor is disconnected, keeps the Board on screen read-only, and can still download it.
    await expect(editorPage.getByTestId('disconnect-notice')).toContainText('The Owner replaced this link')
    await expect(editorPage.getByTestId('tool-rectangle')).toBeDisabled()
    await expect(editorPage.getByTestId('refused-notice')).toHaveCount(0)
    expect(await shapeCount(editorPage)).toBe(1)
    const [png] = await Promise.all([
      editorPage.waitForEvent('download'),
      editorPage.getByRole('button', { name: 'Download my version (PNG)' }).click(),
    ])
    expect(await downloadSize(png)).toBeGreaterThan(0)
    const [svg] = await Promise.all([
      editorPage.waitForEvent('download'),
      editorPage.getByRole('button', { name: 'Download my version (SVG)' }).click(),
    ])
    expect(await downloadSize(svg)).toBeGreaterThan(0)

    // The local copy is removed: no Sketchly database is left in this browser.
    await expect
      .poll(() =>
        editorPage.evaluate(async () => (await indexedDB.databases()).filter((db) => db.name?.startsWith('sketchly-board-')).length),
      )
      .toBe(0)

    // Reloading the old link shows the doesn't-exist page, not the old Board.
    await editorPage.reload()
    await expect(editorPage.getByRole('heading', { name: "This Board doesn't exist" })).toBeVisible()
    await expect(editorPage.getByTestId('board-canvas')).toHaveCount(0)
  } finally {
    await ownerContext.close()
    await editorContext.close()
  }
})
