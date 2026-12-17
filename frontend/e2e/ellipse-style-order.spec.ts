import { expect, test, type Page } from '@playwright/test'

/** Press at a point on the canvas (offsets in CSS pixels from its top-left), drag, release. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  await page.mouse.move(box.x + from.x, box.y + from.y)
  await page.mouse.down()
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 5 })
  await page.mouse.up()
}

async function createBoard(page: Page): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editUrl = await page.getByTestId('edit-link').getAttribute('href')
  if (!editUrl) throw new Error('no edit link')
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  return editUrl
}

async function openCopy(browser: import('@playwright/test').Browser, editUrl: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(editUrl)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  return { context, page }
}

function shapesOn(page: Page) {
  return page.evaluate(() =>
    (window.__sketchly?.board.getShapes() ?? []).map((shape) => ({
      id: shape.id,
      kind: shape.kind,
      strokeColor: shape.strokeColor,
      strokeWidth: shape.strokeWidth,
    })),
  )
}

test('an ellipse drawn in one tab appears in another tab', async ({ page, browser }) => {
  const editUrl = await createBoard(page)
  const other = await openCopy(browser, editUrl)
  try {
    await page.keyboard.press('o')
    await expect(page.getByTestId('tool-ellipse')).toHaveAttribute('aria-pressed', 'true')
    await drag(page, { x: 100, y: 250 }, { x: 300, y: 350 })

    await expect.poll(async () => (await shapesOn(page)).map((s) => s.kind)).toEqual(['ellipse'])
    await expect.poll(async () => (await shapesOn(other.page)).map((s) => s.kind)).toEqual(['ellipse'])
  } finally {
    await other.context.close()
  }
})

test('the stroke colour and width of a selection change in both tabs', async ({ page, browser }) => {
  const editUrl = await createBoard(page)
  await page.keyboard.press('r')
  await drag(page, { x: 100, y: 100 }, { x: 220, y: 160 })
  await expect.poll(async () => (await shapesOn(page)).length).toBe(1)

  const other = await openCopy(browser, editUrl)
  try {
    await expect.poll(async () => (await shapesOn(other.page)).length).toBe(1)

    await page.keyboard.press('v')
    await drag(page, { x: 160, y: 130 }, { x: 160, y: 130 })
    await expect(page.getByTestId('stroke-red')).toBeVisible()
    await page.getByTestId('stroke-red').click()
    await page.getByTestId('width-4').click()

    await expect.poll(async () => (await shapesOn(other.page))[0]).toMatchObject({
      strokeColor: '#e03131',
      strokeWidth: 4,
    })
  } finally {
    await other.context.close()
  }
})

test('bring to front puts the selected Shape on top in both tabs', async ({ page, browser }) => {
  const editUrl = await createBoard(page)
  await page.keyboard.press('r')
  await drag(page, { x: 100, y: 100 }, { x: 220, y: 160 })
  await drag(page, { x: 300, y: 100 }, { x: 420, y: 160 })
  await expect.poll(async () => (await shapesOn(page)).length).toBe(2)
  const [bottom] = await shapesOn(page)

  const other = await openCopy(browser, editUrl)
  try {
    await expect.poll(async () => (await shapesOn(other.page)).length).toBe(2)

    await page.keyboard.press('v')
    await drag(page, { x: 160, y: 130 }, { x: 160, y: 130 })
    await page.getByTestId('bring-to-front').click()

    const topId = async (p: Page) => (await shapesOn(p)).at(-1)?.id
    await expect.poll(() => topId(page)).toBe(bottom.id)
    await expect.poll(() => topId(other.page)).toBe(bottom.id)
  } finally {
    await other.context.close()
  }
})

test('the stacking shortcut sends the selection to the back in both tabs', async ({ page, browser }) => {
  const editUrl = await createBoard(page)
  await page.keyboard.press('r')
  await drag(page, { x: 100, y: 100 }, { x: 220, y: 160 })
  await drag(page, { x: 300, y: 100 }, { x: 420, y: 160 })
  await expect.poll(async () => (await shapesOn(page)).length).toBe(2)
  const [, top] = await shapesOn(page)

  const other = await openCopy(browser, editUrl)
  try {
    await expect.poll(async () => (await shapesOn(other.page)).length).toBe(2)

    await page.keyboard.press('v')
    await drag(page, { x: 320, y: 130 }, { x: 320, y: 130 })
    await page.keyboard.press('Control+Shift+BracketLeft')

    await expect.poll(async () => (await shapesOn(page))[0]?.id).toBe(top.id)
    await expect.poll(async () => (await shapesOn(other.page))[0]?.id).toBe(top.id)
  } finally {
    await other.context.close()
  }
})

test('a plain click selects a Shape without moving it, and the Style panel does not shift the canvas', async ({
  page,
}) => {
  await createBoard(page)
  await page.keyboard.press('r')
  await drag(page, { x: 100, y: 100 }, { x: 220, y: 160 })
  await expect.poll(async () => (await shapesOn(page)).length).toBe(1)

  await page.keyboard.press('v')
  const canvasBefore = await page.getByTestId('board-canvas').boundingBox()
  await drag(page, { x: 160, y: 130 }, { x: 160, y: 130 })
  await expect(page.getByTestId('stroke-red')).toBeVisible()
  expect(await page.getByTestId('board-canvas').boundingBox()).toEqual(canvasBefore)
  await expect.poll(() => page.evaluate(() => window.__sketchly?.board.getShapes()[0]?.y)).toBe(100)
  await expect.poll(async () => (await shapesOn(page)).length).toBe(1)
})

test('the toolbar switches tools by click', async ({ page }) => {
  await createBoard(page)
  await page.getByTestId('tool-ellipse').click()
  await expect(page.getByTestId('tool-ellipse')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('tool-rectangle').click()
  await expect(page.getByTestId('tool-rectangle')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('tool-ellipse')).toHaveAttribute('aria-pressed', 'false')
})
