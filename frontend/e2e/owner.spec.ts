import { expect, test, type Page } from './fixtures'
import { copyViewLink, createBoard, openExport, shapeCount } from './support'

/** Open the Owner menu panel, unless it is already open. */
async function openOwnerMenu(page: Page): Promise<void> {
  if ((await page.getByTestId('owner-menu-panel').count()) === 0) {
    await page.getByTestId('owner-menu-toggle').click()
  }
  await expect(page.getByTestId('owner-menu-panel')).toBeVisible()
}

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

    await openOwnerMenu(ownerPage)
    await expect(ownerPage.getByTestId('owner-lock-toggle')).toHaveText('Lock Board')
    await ownerPage.getByTestId('owner-lock-toggle').click()

    await expect(ownerPage.getByTestId('locked-indicator')).toBeVisible()
    await expect(editorPage.getByTestId('locked-indicator')).toBeVisible()
    await expect(editorPage.getByTestId('read-only-reason')).toHaveText('This Board is locked by its Owner')
    await expect(editorPage.getByTestId('tool-rectangle')).toBeDisabled()
    await expect(editorPage.getByTestId('tool-select')).toBeEnabled()
    // Export still works on a Locked Board.
    await openExport(editorPage)
    await expect(editorPage.getByTestId('export-download')).toBeEnabled()
    await expect(viewerPage.getByTestId('locked-indicator')).toBeVisible()

    // The Owner's own change is refused too, and nobody else sees it.
    await ownerPage.evaluate(() => {
      window.__sketchly?.board.createShape({ kind: 'rectangle', x: 300, y: 300, width: 50, height: 50 })
    })
    await expect(ownerPage.getByTestId('refused-notice')).toContainText('locked')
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
    await openOwnerMenu(strangerPage)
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

const REPLACED_NOTICE = 'The Owner replaced this link, so it no longer works. Ask them for the new one.'
const DELETED_NOTICE = 'This Board was deleted by its Owner.'

test('the Owner replaces the Edit link: the old link disconnects with a notice, the new one works', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const ownerPage = await ownerContext.newPage()
  const oldEditorContext = await browser.newContext()
  const oldEditorPage = await oldEditorContext.newPage()
  const newEditorContext = await browser.newContext()
  const newEditorPage = await newEditorContext.newPage()
  try {
    await ownerContext.grantPermissions(['clipboard-read', 'clipboard-write'])
    const oldEditUrl = await createBoard(ownerPage)
    await openConnected(oldEditorPage, oldEditUrl)

    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('replace-edit-link').click()
    await expect(ownerPage.getByTestId('replaced-link')).toBeVisible()
    const newEditUrl = await ownerPage.getByTestId('replaced-link-value').inputValue()
    expect(newEditUrl).toMatch(/\/board#[A-Za-z0-9_-]{22}$/)
    expect(newEditUrl).not.toBe(oldEditUrl)

    // The Owner's own tab was on the Edit link, so it moved to the new one and stays connected.
    await expect.poll(() => ownerPage.url()).toBe(newEditUrl)
    await expect(ownerPage.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
    await expect(ownerPage.getByTestId('owner-menu')).toBeVisible()

    // The other Editor, on the old link, is told why and can no longer edit.
    await expect(oldEditorPage.getByTestId('disconnect-notice')).toHaveText(REPLACED_NOTICE)
    await expect(oldEditorPage.getByTestId('tool-rectangle')).toBeDisabled()

    // The old link now shows the doesn't-exist page in a new browser.
    const stranger = await browser.newContext()
    const strangerPage = await stranger.newPage()
    try {
      await strangerPage.goto(oldEditUrl)
      await expect(strangerPage.getByRole('heading', { name: "This Board doesn't exist" })).toBeVisible()
    } finally {
      await stranger.close()
    }

    // The new link connects, and the Owner's Copy Edit link offers it.
    await openConnected(newEditorPage, newEditUrl)
    await ownerPage.getByTestId('copy-edit-link').click()
    expect(await ownerPage.evaluate(() => navigator.clipboard.readText())).toBe(newEditUrl)
  } finally {
    await ownerContext.close()
    await oldEditorContext.close()
    await newEditorContext.close()
  }
})

test('the Owner replaces the View link: the Viewer is disconnected, the Editor is not', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const ownerPage = await ownerContext.newPage()
  const viewerContext = await browser.newContext()
  const viewerPage = await viewerContext.newPage()
  const editorContext = await browser.newContext()
  const editorPage = await editorContext.newPage()
  try {
    const editUrl = await createBoard(ownerPage)
    const viewUrl = await copyViewLink(ownerPage)
    await openConnected(viewerPage, viewUrl)
    await openConnected(editorPage, editUrl)

    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('replace-view-link').click()
    await expect(ownerPage.getByTestId('replaced-link')).toContainText('View')
    await expect(viewerPage.getByTestId('disconnect-notice')).toHaveText(REPLACED_NOTICE)
    await expect(editorPage.getByTestId('disconnect-notice')).toHaveCount(0)
    await expect(editorPage.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  } finally {
    await ownerContext.close()
    await viewerContext.close()
    await editorContext.close()
  }
})

test('the Owner sets a link expiry and sees it; never clears it', async ({ page }) => {
  await createBoard(page)
  await openOwnerMenu(page)
  await expect(page.getByTestId('expiry-edit-current')).toHaveText('Never expires')
  await page.getByTestId('expiry-edit-select').selectOption('7')
  await expect(page.getByTestId('owner-menu-status')).toContainText('Edit link expires')
  await expect(page.getByTestId('expiry-edit-current')).toContainText('Expires')

  await page.getByTestId('expiry-edit-select').selectOption('never')
  await expect(page.getByTestId('expiry-edit-current')).toHaveText('Never expires')
  await expect(page.getByTestId('expiry-view-current')).toHaveText('Never expires')
})

test('deleting the Board needs confirmation; after it, every tab shows the doesn\'t-exist page', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const ownerPage = await ownerContext.newPage()
  const editorContext = await browser.newContext()
  const editorPage = await editorContext.newPage()
  try {
    const editUrl = await createBoard(ownerPage)
    await openConnected(editorPage, editUrl)

    await openOwnerMenu(ownerPage)
    await ownerPage.getByTestId('delete-board').click()
    await expect(ownerPage.getByTestId('delete-dialog')).toBeVisible()
    await ownerPage.getByTestId('delete-cancel').click()
    await expect(ownerPage.getByTestId('delete-dialog')).toHaveCount(0)
    await expect(editorPage.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

    await ownerPage.getByTestId('delete-board').click()
    await ownerPage.getByTestId('delete-confirm').click()

    await expect(editorPage.getByRole('heading', { name: "This Board doesn't exist" })).toBeVisible()
    await expect(editorPage.getByTestId('disconnect-notice')).toHaveText(DELETED_NOTICE)
    await expect(ownerPage.getByRole('heading', { name: "This Board doesn't exist" })).toBeVisible()

    // The Board is gone for every later visit too.
    const later = await browser.newContext()
    const laterPage = await later.newPage()
    try {
      await laterPage.goto(editUrl)
      await expect(laterPage.getByRole('heading', { name: "This Board doesn't exist" })).toBeVisible()
    } finally {
      await later.close()
    }
  } finally {
    await ownerContext.close()
    await editorContext.close()
  }
})
