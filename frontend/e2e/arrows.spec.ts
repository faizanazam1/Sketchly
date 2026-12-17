import { expect, test } from '@playwright/test'
import { allShapes, createBoard, drag } from './support'

/** The arrows on a page's copy of the Board, with their resolved ends. */
async function arrowsOf(page: import('@playwright/test').Page) {
  const shapes = await allShapes(page)
  return (shapes ?? []).filter((shape) => shape.kind === 'arrow')
}

test('an arrow bound to a rectangle follows it when another tab moves the rectangle', async ({ page, browser }) => {
  const editUrl = await createBoard(page)

  // A rectangle at (100, 100), 100 by 100, drawn with the rectangle tool.
  await page.keyboard.press('r')
  await drag(page, { x: 100, y: 100 }, { x: 200, y: 200 })
  await expect
    .poll(() => page.evaluate(() => window.__sketchly?.board.getShapes().length))
    .toBe(1)
  const rect = (await allShapes(page))?.[0]
  expect(rect).toMatchObject({ kind: 'rectangle', x: 100, y: 100, width: 100, height: 100 })

  // An arrow from inside the rectangle (its centre) to empty space.
  await page.keyboard.press('a')
  await drag(page, { x: 150, y: 150 }, { x: 400, y: 150 })
  await expect.poll(async () => (await arrowsOf(page)).length).toBe(1)
  // Attach point (150, 150) is the centre; the arrow leaves the box's right edge at x = 200.
  await expect.poll(async () => (await arrowsOf(page))[0]?.start).toMatchObject({ x: 200, y: 150, attached: true })

  const otherContext = await browser.newContext()
  try {
    const other = await otherContext.newPage()
    await other.goto(editUrl)
    await expect(other.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
    await expect.poll(async () => (await arrowsOf(other)).length).toBe(1)

    // Move the rectangle 100 to the right in the other tab.
    await other.keyboard.press('v')
    await drag(other, { x: 150, y: 150 }, { x: 250, y: 150 })
    await expect
      .poll(() => other.evaluate(() => window.__sketchly?.board.getShapes().find((s) => s.kind === 'rectangle')?.x))
      .toBe(200)

    // In this tab the attach point is now (250, 150); the arrow leaves the moved box at x = 300.
    await expect
      .poll(async () => (await arrowsOf(page))[0]?.start)
      .toMatchObject({ x: 300, y: 150, attached: true })
  } finally {
    await otherContext.close()
  }
})
