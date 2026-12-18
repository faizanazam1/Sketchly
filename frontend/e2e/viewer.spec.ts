import { expect, test, type Page } from './fixtures'
import { allShapes, canvasBox, copyViewLink, createBoard, drag, shapeCount } from './support'

/** The creator's page: its Edit link, and its View link copied with the Copy View link button. */
async function createWithLinks(page: Page): Promise<{ editUrl: string; viewUrl: string }> {
  const editUrl = await createBoard(page)
  const viewUrl = await copyViewLink(page)
  return { editUrl, viewUrl }
}

async function openConnected(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
}


test('the View link opens read-only: tools disabled with a reason, and drawing changes nothing', async ({ browser }) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const viewer = await browser.newContext()
  const viewerPage = await viewer.newPage()
  try {
    const { viewUrl } = await createWithLinks(creatorPage)
    await creatorPage.evaluate(() => {
      window.__sketchly?.board.createShape({ kind: 'rectangle', x: 100, y: 100, width: 120, height: 60 })
    })
    await expect.poll(() => shapeCount(creatorPage)).toBe(1)
    const before = await allShapes(creatorPage)

    await openConnected(viewerPage, viewUrl)
    await expect(viewerPage.getByTestId('read-only-reason')).toHaveText(/editing is off/)
    await expect(viewerPage.getByTestId('tool-rectangle')).toBeDisabled()
    await expect(viewerPage.getByTestId('tool-text')).toBeDisabled()
    await expect(viewerPage.getByTestId('tool-select')).toBeEnabled()
    await expect(viewerPage.getByTestId('undo')).toBeDisabled()
    await expect(viewerPage.getByTestId('delete')).toBeDisabled()
    await expect.poll(() => shapeCount(viewerPage)).toBe(1)

    // Shortcut for a tool is ignored, then drawing and moving the existing Shape change nothing.
    await viewerPage.keyboard.press('r')
    await drag(viewerPage, { x: 300, y: 300 }, { x: 450, y: 380 })
    await drag(viewerPage, { x: 160, y: 130 }, { x: 260, y: 230 })
    await viewerPage.keyboard.press('Delete')
    await viewerPage.keyboard.press('Control+z')
    await viewerPage.waitForTimeout(300)

    expect(await shapeCount(viewerPage)).toBe(1)
    expect(await allShapes(viewerPage)).toEqual(before)
    expect(await allShapes(creatorPage)).toEqual(before)
    await expect(viewerPage.getByTestId('refusal-notice')).toHaveCount(0)
  } finally {
    await creator.close()
    await viewer.close()
  }
})

test('the Viewer is listed with a "viewing" badge, and its cursor is labelled', async ({ browser }) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const viewer = await browser.newContext()
  const viewerPage = await viewer.newPage()
  try {
    const { viewUrl } = await createWithLinks(creatorPage)
    await openConnected(viewerPage, viewUrl)

    const viewerEntry = creatorPage.locator('[data-testid="participant"][data-role="viewer"]')
    await expect(viewerEntry).toHaveCount(1)
    await expect(viewerEntry.getByTestId('viewing-badge')).toHaveText('viewing')
    await expect(creatorPage.locator('[data-testid="participant"][data-self="true"][data-role="editor"]')).toHaveCount(1)

    // The Viewer moves its pointer over the canvas; the Editor's tab receives its cursor with the role.
    const box = await canvasBox(viewerPage)
    await viewerPage.mouse.move(box.x + 200, box.y + 200)
    await expect
      .poll(() =>
        creatorPage.evaluate(() =>
          window.__sketchly?.presence?.remotes().some((remote) => remote.role === 'viewer' && remote.cursor !== null),
        ),
      )
      .toBe(true)
  } finally {
    await creator.close()
    await viewer.close()
  }
})

test('the creator can copy the Edit and View links, also after a reload', async ({ browser }) => {
  const creator = await browser.newContext()
  await creator.grantPermissions(['clipboard-read', 'clipboard-write'])
  const page = await creator.newPage()
  try {
    const { editUrl, viewUrl } = await createWithLinks(page)
    await expect(page.getByTestId('copy-edit-link')).toBeVisible()
    await expect(page.getByTestId('copy-view-link')).toBeVisible()

    await page.getByTestId('copy-view-link').click()
    await expect(page.getByTestId('copy-status')).toHaveText('View link copied')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(viewUrl)

    // After a reload the creator no longer has the link state, but the secrets are remembered.
    await openConnected(page, editUrl)
    // The Owner link is shown once, right after creation, not after a reload.
    await expect(page.getByTestId('owner-link-dialog')).toHaveCount(0)
    await page.getByTestId('copy-edit-link').click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(editUrl)
    await page.getByTestId('copy-view-link').click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(viewUrl)
  } finally {
    await creator.close()
  }
})

test('an Editor who opened only an Edit link copies the Edit link, and a Viewer only the View link', async ({ browser }) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const editor = await browser.newContext()
  await editor.grantPermissions(['clipboard-read', 'clipboard-write'])
  const editorPage = await editor.newPage()
  const viewer = await browser.newContext()
  await viewer.grantPermissions(['clipboard-read', 'clipboard-write'])
  const viewerPage = await viewer.newPage()
  try {
    const { editUrl, viewUrl } = await createWithLinks(creatorPage)

    await openConnected(editorPage, editUrl)
    await expect(editorPage.getByTestId('copy-edit-link')).toBeVisible()
    await expect(editorPage.getByTestId('copy-view-link')).toHaveCount(0)
    await editorPage.getByTestId('copy-edit-link').click()
    expect(await editorPage.evaluate(() => navigator.clipboard.readText())).toBe(editUrl)

    await openConnected(viewerPage, viewUrl)
    await expect(viewerPage.getByTestId('copy-view-link')).toBeVisible()
    await expect(viewerPage.getByTestId('copy-edit-link')).toHaveCount(0)
    await viewerPage.getByTestId('copy-view-link').click()
    expect(await viewerPage.evaluate(() => navigator.clipboard.readText())).toBe(viewUrl)
  } finally {
    await creator.close()
    await editor.close()
    await viewer.close()
  }
})
