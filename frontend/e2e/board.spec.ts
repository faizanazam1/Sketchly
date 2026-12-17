import { expect, test, type Page } from '@playwright/test'

/** Draw a rectangle with a press, drag and release on the Board canvas. */
async function drawRectangle(page: Page): Promise<void> {
  const canvas = page.getByTestId('board-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  const startX = box.x + 100
  const startY = box.y + 100
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 120, startY + 60, { steps: 5 })
  await page.mouse.up()
}

async function shapeCount(page: Page): Promise<number | undefined> {
  return page.evaluate(() => window.__sketchly?.board.getShapes().length)
}

test('a rectangle drawn in one tab appears in another tab on the same Board', async ({ page, browser }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editLink = page.getByTestId('edit-link')
  await expect(editLink).toBeVisible()
  const editUrl = await editLink.getAttribute('href')
  expect(editUrl).toBeTruthy()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

  const otherContext = await browser.newContext()
  try {
    const other = await otherContext.newPage()
    await other.goto(editUrl ?? '/')
    await expect(other.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

    await drawRectangle(page)

    await expect.poll(() => shapeCount(page)).toBe(1)
    await expect.poll(() => shapeCount(other)).toBe(1)
  } finally {
    await otherContext.close()
  }
})

test('an unknown link shows "This Board doesn\'t exist"', async ({ page }) => {
  await page.goto('/board#AAAAAAAAAAAAAAAAAAAAAA')
  await expect(page.getByRole('heading', { name: "This Board doesn't exist" })).toBeVisible()
})
