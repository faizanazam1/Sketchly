import { expect, test, type Page } from './fixtures'
import { copyViewLink, createBoard, drag, shapeCount } from './support'

async function openConnected(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
}

async function drawRectangle(page: Page, x: number, y: number): Promise<void> {
  await page.keyboard.press('r')
  await drag(page, { x, y }, { x: x + 80, y: y + 60 })
  await page.keyboard.press('Escape')
}

test('an Editor clears only their own work, after a confirmation', async ({ page, browser }) => {
  const editLink = await createBoard(page)
  await drawRectangle(page, 100, 100)

  const other = await browser.newContext()
  const editor = await other.newPage()
  try {
    await openConnected(editor, editLink)
    await expect.poll(() => shapeCount(editor)).toBe(1)
    // Nothing of the Editor's own yet, so there is nothing for them to clear.
    await expect(editor.getByTestId('clear-board')).toBeDisabled()

    await drawRectangle(editor, 300, 100)
    await drawRectangle(editor, 300, 250)
    await expect.poll(() => shapeCount(page)).toBe(3)

    await editor.getByTestId('clear-board').click()
    const dialog = editor.getByTestId('clear-dialog')
    await expect(dialog).toContainText('Clear your work?')
    await expect(dialog.getByTestId('clear-all')).toHaveCount(0)
    await dialog.getByTestId('clear-cancel').click()
    await expect(dialog).toHaveCount(0)
    expect(await shapeCount(editor)).toBe(3)

    await editor.getByTestId('clear-board').click()
    await editor.getByTestId('clear-mine').click()
    await expect.poll(() => shapeCount(editor)).toBe(1)
    await expect.poll(() => shapeCount(page)).toBe(1)
    await expect(editor.getByTestId('clear-board')).toBeDisabled()
  } finally {
    await other.close()
  }
})

test('the Owner chooses between their own work and the entire Board, and Undo restores', async ({ page, browser }) => {
  const editLink = await createBoard(page)
  await drawRectangle(page, 100, 100)

  const other = await browser.newContext()
  const editor = await other.newPage()
  try {
    await openConnected(editor, editLink)
    await drawRectangle(editor, 300, 100)
    await expect.poll(() => shapeCount(page)).toBe(2)

    await page.getByTestId('clear-board').click()
    const dialog = page.getByTestId('clear-dialog')
    await expect(dialog).toContainText('Clear the Board?')
    await dialog.getByTestId('clear-mine').click()
    await expect.poll(() => shapeCount(editor)).toBe(1)

    await page.getByTestId('clear-board').click()
    await expect(page.getByTestId('clear-mine')).toBeDisabled()
    await page.getByTestId('clear-all').click()
    await expect.poll(() => shapeCount(editor)).toBe(0)
    await expect(page.getByTestId('clear-board')).toBeDisabled()

    await page.keyboard.press('Control+z')
    await expect.poll(() => shapeCount(editor)).toBe(1)
  } finally {
    await other.close()
  }
})

test('Viewers have no Clear button', async ({ page, browser }) => {
  await createBoard(page)
  const viewLink = await copyViewLink(page)
  const other = await browser.newContext()
  const viewer = await other.newPage()
  try {
    await openConnected(viewer, viewLink)
    await expect(viewer.getByTestId('board-canvas')).toBeVisible()
    await expect(viewer.getByTestId('clear-board')).toHaveCount(0)
  } finally {
    await other.close()
  }
})
