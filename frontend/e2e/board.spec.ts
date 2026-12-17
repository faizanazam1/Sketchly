import { expect, test, type Page } from '@playwright/test'

/** Draw a rectangle with a press, drag and release on the Board canvas, using the Rectangle tool. */
async function drawRectangle(page: Page): Promise<void> {
  await page.keyboard.press('r')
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

/** Press at a point on the canvas (offsets are in CSS pixels from its top-left), drag, release. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const canvas = page.getByTestId('board-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  await page.mouse.move(box.x + from.x, box.y + from.y)
  await page.mouse.down()
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 5 })
  await page.mouse.up()
}

/** Canvas-relative point to page coordinates. */
async function canvasX(page: Page, x: number): Promise<number> {
  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  return box.x + x
}

async function canvasY(page: Page, y: number): Promise<number> {
  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  return box.y + y
}

async function shapeX(page: Page): Promise<number | undefined> {
  return page.evaluate(() => window.__sketchly?.board.getShapes()[0]?.x)
}

test('a move in tab A shows in tab B', async ({ page, browser }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editUrl = await page.getByTestId('edit-link').getAttribute('href')
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await drawRectangle(page)
  await expect.poll(() => shapeX(page)).toBe(100)

  const otherContext = await browser.newContext()
  try {
    const other = await otherContext.newPage()
    await other.goto(editUrl ?? '/')
    await expect(other.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
    await expect.poll(() => shapeX(other)).toBe(100)

    await page.keyboard.press('v')
    await drag(page, { x: 160, y: 130 }, { x: 260, y: 170 })

    await expect.poll(() => shapeX(page)).toBe(200)
    await expect.poll(() => shapeX(other)).toBe(200)
  } finally {
    await otherContext.close()
  }
})

test('Delete removes the selected rectangle in both tabs', async ({ page, browser }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editUrl = await page.getByTestId('edit-link').getAttribute('href')
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await drawRectangle(page)
  await expect.poll(() => shapeCount(page)).toBe(1)

  const otherContext = await browser.newContext()
  try {
    const other = await otherContext.newPage()
    await other.goto(editUrl ?? '/')
    await expect.poll(() => shapeCount(other)).toBe(1)

    await page.keyboard.press('v')
    await drag(page, { x: 160, y: 130 }, { x: 160, y: 130 })
    await expect.poll(() => page.evaluate(() => window.__sketchly?.selectedIds().length)).toBe(1)
    await page.keyboard.press('Delete')

    await expect.poll(() => shapeCount(page)).toBe(0)
    await expect.poll(() => shapeCount(other)).toBe(0)
  } finally {
    await otherContext.close()
  }
})

test('box selection, delete and undo restore several rectangles in one step', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await page.keyboard.press('r')
  await drag(page, { x: 100, y: 100 }, { x: 220, y: 160 })
  await drag(page, { x: 300, y: 100 }, { x: 420, y: 160 })
  await expect.poll(() => shapeCount(page)).toBe(2)

  // Drag a selection box on empty space that covers both rectangles.
  await page.keyboard.press('v')
  await drag(page, { x: 80, y: 80 }, { x: 440, y: 190 })
  await expect.poll(() => page.evaluate(() => window.__sketchly?.selectedIds().length)).toBe(2)

  // Shift-click the left rectangle to take it out of the selection.
  await page.keyboard.down('Shift')
  await page.mouse.click(await canvasX(page, 160), await canvasY(page, 130))
  await page.keyboard.up('Shift')
  await expect.poll(() => page.evaluate(() => window.__sketchly?.selectedIds().length)).toBe(1)

  await page.keyboard.press('Delete')
  await expect.poll(() => shapeCount(page)).toBe(1)

  await page.keyboard.press('Control+z')
  await expect.poll(() => shapeCount(page)).toBe(2)
})

test('dragging a resize handle changes the rectangle size and undo restores it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await page.keyboard.press('r')
  await drawRectangle(page)
  await expect.poll(() => shapeCount(page)).toBe(1)

  await page.keyboard.press('v')
  await drag(page, { x: 160, y: 130 }, { x: 160, y: 130 })
  // The south-east corner of the rectangle at (100, 100, 120, 60) is at (220, 160).
  await drag(page, { x: 220, y: 160 }, { x: 270, y: 180 })

  await expect.poll(() => page.evaluate(() => window.__sketchly?.board.getShapes()[0]?.width)).toBe(170)
  await expect.poll(() => page.evaluate(() => window.__sketchly?.board.getShapes()[0]?.height)).toBe(80)

  await page.keyboard.press('Control+z')
  await expect.poll(() => page.evaluate(() => window.__sketchly?.board.getShapes()[0]?.width)).toBe(120)
})

test('an unknown link shows "This Board doesn\'t exist"', async ({ page }) => {
  await page.goto('/board#AAAAAAAAAAAAAAAAAAAAAA')
  await expect(page.getByRole('heading', { name: "This Board doesn't exist" })).toBeVisible()
})
