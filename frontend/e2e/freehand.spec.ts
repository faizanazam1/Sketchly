import { expect, test, type Page } from '@playwright/test'

/** Stored points of every freehand Shape on the page's copy of the Board. */
async function strokes(page: Page): Promise<number[][][] | undefined> {
  return page.evaluate(() =>
    window.__sketchly?.board
      .getShapes()
      .flatMap((shape) => (shape.kind === 'freehand' ? [shape.points.map((point) => [...point])] : [])),
  )
}

test('a freehand stroke drawn in one tab appears in another tab and survives reload', async ({ page, browser }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editUrl = await page.getByTestId('edit-link').getAttribute('href')
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

  const otherContext = await browser.newContext()
  try {
    const other = await otherContext.newPage()
    await other.goto(editUrl ?? '/')
    await expect(other.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

    await page.keyboard.press('p')
    const box = await page.getByTestId('board-canvas').boundingBox()
    if (!box) throw new Error('canvas has no layout box')
    // A wavy path drawn with several mouse steps per segment.
    const path = [
      [100, 100],
      [160, 130],
      [220, 100],
      [280, 150],
    ]
    await page.mouse.move(box.x + path[0][0], box.y + path[0][1])
    await page.mouse.down()
    for (const [x, y] of path.slice(1)) {
      await page.mouse.move(box.x + x, box.y + y, { steps: 10 })
    }
    await page.mouse.up()

    await expect.poll(() => strokes(page)).toHaveLength(1)
    const drawn = await strokes(page)
    expect(drawn?.[0].length).toBeGreaterThan(path.length)
    // Mouse input carries a constant pressure of 0.5 and points are rounded to 0.01.
    for (const [x, y, pressure] of drawn?.[0] ?? []) {
      expect(pressure).toBe(0.5)
      expect(Math.round(x * 100) / 100).toBe(x)
      expect(Math.round(y * 100) / 100).toBe(y)
    }

    await expect.poll(() => strokes(other)).toEqual(drawn)

    await page.reload()
    await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
    await expect.poll(() => strokes(page)).toEqual(drawn)
  } finally {
    await otherContext.close()
  }
})
