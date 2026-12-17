import { expect, test, type Page } from '@playwright/test'

/** Drag on one Participant's canvas, from and to are canvas-relative CSS pixels. */
async function drag(page: Page, participantId: string, from: { x: number; y: number }, to: { x: number; y: number }) {
  const canvas = page.getByTestId(`participant-${participantId}`).locator('canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  await page.mouse.move(box.x + from.x, box.y + from.y)
  await page.mouse.down()
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 5 })
  await page.mouse.up()
}

/** Set a range or number input through the UI, so React sees the change. */
async function setControl(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value)
}

test('the lab makes no server requests and converges after random edits and settle', async ({ page }) => {
  // The only origin the lab may use is the frontend's own (the Vite dev server). The backend is on
  // another origin, so every request and WebSocket to it is refused and recorded.
  const frontendHost = new URL(test.info().project.use.baseURL ?? '').host
  const serverRequests: string[] = []
  const webSockets: string[] = []
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).host === frontendHost) return route.continue()
    serverRequests.push(url)
    return route.abort()
  })
  page.on('websocket', (socket) => webSockets.push(socket.url()))

  await page.goto('/lab')
  await expect(page.getByRole('heading', { name: 'Conflict lab' })).toBeVisible()
  await expect(page.getByTestId('participant-p1')).toBeVisible()
  const databases = await page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name ?? ''))
  expect(databases.filter((name) => name.startsWith('sketchly-board-'))).toEqual([])

  await page.getByLabel('Participants').selectOption('3')
  await expect(page.getByTestId('participants').locator('.participant-panel')).toHaveCount(3)

  await page.getByRole('button', { name: 'Random edits' }).click()
  await page.getByRole('button', { name: 'Settle' }).click()
  await expect(page.getByTestId('convergence')).toHaveAttribute('data-converged', 'true')
  await expect(page.getByTestId('convergence-verdict')).toHaveText('All copies identical')
  const fingerprints = await page.getByTestId('copy-fingerprint').allTextContents()
  expect(fingerprints).toHaveLength(3)
  expect(new Set(fingerprints).size).toBe(1)

  // No request left the frontend's origin, and the only WebSocket is the dev server's HMR socket
  // (on the frontend host; it is dev tooling, not app traffic).
  expect(serverRequests).toEqual([])
  expect(webSockets.filter((url) => new URL(url).host !== frontendHost)).toEqual([])
})

test('a rectangle drawn with a high delay is queued, then appears in every panel after settle', async ({ page }) => {
  await page.goto('/lab')
  await page.getByLabel('Participants').selectOption('3')
  await page.getByRole('button', { name: 'Random edits' }).click()
  await page.getByRole('button', { name: 'Settle' }).click()
  await expect(page.getByTestId('convergence-verdict')).toHaveText('All copies identical')
  const countsBefore = await page.getByTestId('shape-count').allTextContents()
  const before = Number(countsBefore[0])

  // Long delays, and no drops or duplicates, so every message stays queued until settle.
  await setControl(page, 'Min delay', '20000')
  await setControl(page, 'Max delay', '20000')
  await setControl(page, 'Drop rate', '0')
  await setControl(page, 'Duplicate rate', '0')

  const panel1 = page.getByTestId('participant-p1')
  await panel1.getByRole('button', { name: 'Rectangle' }).click()
  await drag(page, 'p1', { x: 60, y: 60 }, { x: 180, y: 130 })

  await expect(page.getByTestId('queue-item')).toHaveCount(2)
  await expect(page.getByTestId('queue-item').first()).toContainText('Commit')
  await expect(page.getByTestId('convergence-verdict')).toHaveText('Copies differ')
  await expect(page.getByTestId('shape-count').nth(0)).toHaveText(String(before + 1))
  await expect(page.getByTestId('shape-count').nth(1)).toHaveText(String(before))

  await page.getByRole('button', { name: 'Settle' }).click()
  await expect(page.getByTestId('queue-count')).toHaveText('0')
  await expect(page.getByTestId('convergence-verdict')).toHaveText('All copies identical')
  await expect(page.getByTestId('shape-count')).toHaveText([String(before + 1), String(before + 1), String(before + 1)])
})

test('keyboard shortcuts act only on the focused Participant', async ({ page }) => {
  await page.goto('/lab')
  await page.getByLabel('Participants').selectOption('2')
  await drag(page, 'p2', { x: 40, y: 40 }, { x: 60, y: 60 })

  await page.keyboard.press('r')
  await expect(page.getByTestId('participant-p2').getByTestId('tool-rectangle')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('participant-p1').getByTestId('tool-rectangle')).toHaveAttribute('aria-pressed', 'false')
})

test('a disconnected Participant keeps its edits to itself until it reconnects', async ({ page }) => {
  await page.goto('/lab')
  await page.getByLabel('Participants').selectOption('2')
  await page.getByTestId('participant-p2').getByTestId('online-toggle').click()
  await expect(page.getByTestId('participant-p2').getByTestId('participant-status')).toHaveText('Disconnected')
  await page.getByRole('button', { name: 'Random edits' }).click()
  await page.getByRole('button', { name: 'Settle' }).click()
  await expect(page.getByTestId('settle-hint')).toContainText('Participant 2 is disconnected')
  await expect(page.getByTestId('convergence-verdict')).toHaveText('Copies differ')

  await page.getByTestId('participant-p2').getByTestId('online-toggle').click()
  await page.getByRole('button', { name: 'Settle' }).click()
  await expect(page.getByTestId('convergence-verdict')).toHaveText('All copies identical')
})
