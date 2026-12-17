import { expect, test, type Page } from '@playwright/test'

/** Page coordinates of a canvas-relative point (CSS pixels), as a tuple for page.mouse. */
async function pointOf(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  return [box.x + x, box.y + y]
}

/** Text of the first text or sticky Shape on the copy, or undefined if there is none. */
async function firstNoteText(page: Page): Promise<string | undefined> {
  return page.evaluate(() => {
    const shape = window.__sketchly?.board.getShapes().find((s) => s.kind === 'sticky' || s.kind === 'text')
    return shape && 'text' in shape ? shape.text : undefined
  })
}

async function firstNoteFontSize(page: Page): Promise<number | undefined> {
  return page.evaluate(() => window.__sketchly?.board.getShapes().find((s) => s.kind === 'sticky')?.fontSize)
}

async function openBoardInTwoTabs(page: Page, browser: import('@playwright/test').Browser) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editUrl = await page.getByTestId('edit-link').getAttribute('href')
  expect(editUrl).toBeTruthy()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

  const otherContext = await browser.newContext()
  const other = await otherContext.newPage()
  await other.goto(editUrl ?? '/')
  await expect(other.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  return { other, otherContext }
}

test('typing in a sticky note in one tab shows in the other tab as you type', async ({ page, browser }) => {
  const { other, otherContext } = await openBoardInTwoTabs(page, browser)
  try {
    await page.keyboard.press('s')
    await page.mouse.click(...(await pointOf(page, 100, 100)))

    const editor = page.getByTestId('text-editor')
    await expect(editor).toBeFocused()
    await page.keyboard.type('Hello')
    await expect.poll(() => firstNoteText(other)).toBe('Hello')

    await page.keyboard.type(' there')
    await expect.poll(() => firstNoteText(other)).toBe('Hello there')

    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await expect.poll(() => firstNoteText(page)).toBe('Hello there')
  } finally {
    await otherContext.close()
  }
})

test('a font size change on a sticky note in one tab syncs to the other', async ({ page, browser }) => {
  const { other, otherContext } = await openBoardInTwoTabs(page, browser)
  try {
    await page.keyboard.press('s')
    await page.mouse.click(...(await pointOf(page, 100, 100)))
    await page.keyboard.type('Big')
    await page.keyboard.press('Escape')

    await page.getByTestId('font-size-40').click()

    await expect.poll(() => firstNoteFontSize(other)).toBe(40)
  } finally {
    await otherContext.close()
  }
})

/** Stored sticky colour of the first sticky note on the copy. */
async function firstNoteColour(page: Page): Promise<string | undefined> {
  return page.evaluate(() => window.__sketchly?.board.getShapes().find((s) => s.kind === 'sticky')?.stickyColor)
}

test('a sticky colour change in one tab syncs to the other', async ({ page, browser }) => {
  const { other, otherContext } = await openBoardInTwoTabs(page, browser)
  try {
    await page.keyboard.press('s')
    await page.mouse.click(...(await pointOf(page, 100, 100)))
    await page.keyboard.type('Colour')
    await page.keyboard.press('Escape')

    await page.getByTestId('sticky-blue').click()

    await expect.poll(() => firstNoteColour(other)).toBe('#a5d8ff')
  } finally {
    await otherContext.close()
  }
})

test('double-clicking a sticky note with the select tool reopens its text box', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

  await page.keyboard.press('s')
  await page.mouse.click(...(await pointOf(page, 100, 100)))
  await page.keyboard.type('Edit me')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('text-editor')).toHaveCount(0)

  await page.keyboard.press('v')
  await page.mouse.dblclick(...(await pointOf(page, 150, 150)))

  await expect(page.getByTestId('text-editor')).toHaveValue('Edit me')
  await expect(page.getByTestId('text-editor')).toBeFocused()
})

