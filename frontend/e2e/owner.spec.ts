import { expect, test, type Page } from './fixtures'
import { copyViewLink, createBoard, shapeCount } from './support'

async function openConnected(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
}

test('the Owner link is shown once after creation with a bookmark prompt, and not again after a reload', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()

  const dialog = page.getByTestId('owner-link-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(/bookmark/i)
  const shown = await page.getByTestId('owner-link-value').inputValue()
  expect(shown).toMatch(/\/board#[A-Za-z0-9_-]{22}$/)

  await page.getByTestId('owner-link-copy').click()
  await expect(page.getByTestId('owner-link-status')).toHaveText('Owner link copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown)

  await page.getByTestId('owner-link-dismiss').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('owner-menu')).toBeVisible()

  await page.reload()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await expect(page.getByTestId('owner-link-dialog')).toHaveCount(0)
  // The creating browser keeps the Owner secret, so the menu is still there after a reload.
  await expect(page.getByTestId('owner-menu')).toBeVisible()
})

test('the Owner locks in one tab: an editor tab disables its tools and shows Locked; unlock re-enables them', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const ownerPage = await ownerContext.newPage()
  const editorContext = await browser.newContext()
  const editorPage = await editorContext.newPage()
  const viewerContext = await browser.newContext()
  const viewerPage = await viewerContext.newPage()
  try {
    const editUrl = await createBoard(ownerPage)
    await ownerPage.evaluate(() => {
      window.__sketchly?.board.createShape({ kind: 'rectangle', x: 100, y: 100, width: 120, height: 60 })
    })
    await openConnected(editorPage, editUrl)
    await expect.poll(() => shapeCount(editorPage)).toBe(1)
    const viewUrl = await copyViewLink(ownerPage)
    await openConnected(viewerPage, viewUrl)

    await expect(ownerPage.getByTestId('owner-lock-toggle')).toHaveText('Lock Board')
    await ownerPage.getByTestId('owner-lock-toggle').click()

    await expect(ownerPage.getByTestId('locked-indicator')).toBeVisible()
    await expect(editorPage.getByTestId('locked-indicator')).toBeVisible()
    await expect(editorPage.getByTestId('read-only-reason')).toHaveText('This Board is locked by its Owner')
    await expect(editorPage.getByTestId('tool-rectangle')).toBeDisabled()
    await expect(editorPage.getByTestId('tool-select')).toBeEnabled()
    // Export still works on a Locked Board.
    await expect(editorPage.getByTestId('export-download')).toBeEnabled()
    await expect(viewerPage.getByTestId('locked-indicator')).toBeVisible()

    // The Owner's own change is refused too, and nobody else sees it.
    await ownerPage.evaluate(() => {
      window.__sketchly?.board.createShape({ kind: 'rectangle', x: 300, y: 300, width: 50, height: 50 })
    })
    await expect(ownerPage.getByTestId('refusal-notice')).toContainText('locked')
    await expect.poll(() => shapeCount(editorPage)).toBe(1)
    await expect(ownerPage.getByTestId('owner-lock-toggle')).toHaveText('Unlock Board')

    await ownerPage.getByTestId('owner-lock-toggle').click()
    await expect(editorPage.getByTestId('locked-indicator')).toHaveCount(0)
    await expect(editorPage.getByTestId('read-only-reason')).toHaveCount(0)
    await expect(editorPage.getByTestId('tool-rectangle')).toBeEnabled()
    await expect(ownerPage.getByTestId('owner-lock-toggle')).toHaveText('Lock Board')

    // Unlocking re-enables Editors only: the Viewer is still read-only.
    await expect(viewerPage.getByTestId('read-only-reason')).toContainText('editing is off')
    await expect(viewerPage.getByTestId('tool-rectangle')).toBeDisabled()
  } finally {
    await ownerContext.close()
    await editorContext.close()
    await viewerContext.close()
  }
})

test('the Owner link opens with the Owner menu in a browser that has never seen the Board', async ({ page, browser }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  await expect(page.getByTestId('owner-link-dialog')).toBeVisible()
  const ownerUrl = await page.getByTestId('owner-link-value').inputValue()

  const stranger = await browser.newContext()
  const strangerPage = await stranger.newPage()
  try {
    await openConnected(strangerPage, ownerUrl)
    await expect(strangerPage.getByTestId('owner-link-dialog')).toHaveCount(0)
    await expect(strangerPage.getByTestId('owner-menu')).toBeVisible()
    await strangerPage.getByTestId('owner-lock-toggle').click()
    await expect(strangerPage.getByTestId('locked-indicator')).toBeVisible()
    await expect(page.getByTestId('locked-indicator')).toBeVisible()
  } finally {
    await stranger.close()
  }
})

test('a browser without the Owner secret sees no Owner menu', async ({ browser }) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const editor = await browser.newContext()
  const editorPage = await editor.newPage()
  try {
    const editUrl = await createBoard(creatorPage)
    await openConnected(editorPage, editUrl)
    await expect(editorPage.getByTestId('owner-menu')).toHaveCount(0)
  } finally {
    await creator.close()
    await editor.close()
  }
})
