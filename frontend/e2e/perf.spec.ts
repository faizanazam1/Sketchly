import { expect, test } from '@playwright/test'
import { canvasBox, createBoard, shapeCount } from './support'

const SHAPES = 10_000
const STEPS = 60

/** A hash of the canvas pixels, to compare two paints of the same state. */
async function canvasPixels(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(async () => {
    const canvas = document.querySelector('canvas[data-testid="board-canvas"]') as HTMLCanvasElement
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    return canvas.toDataURL()
  })
}

/** Average repaint time, from the development hook, for the paints recorded since the last reset. */
async function measure(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const stats = window.__sketchly?.redrawStats()
    if (!stats) throw new Error('no redraw stats')
    return { ...stats, averageMs: stats.paints > 0 ? stats.totalMs / stats.paints : 0 }
  })
}

test('a Board with 10,000 rectangles stays responsive while a Shape is dragged', async ({ page }) => {
  test.setTimeout(180_000)
  const editUrl = await createBoard(page)
  await page.goto(editUrl.replace('/board#', `/board?stress=${SHAPES}#`))
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await expect.poll(() => shapeCount(page), { timeout: 60_000 }).toBe(SHAPES)

  const box = await canvasBox(page)
  // Shape 1040 is at column 40, row 10 of the grid: board (560, 140), 10 x 10.
  const from = { x: box.x + 565, y: box.y + 145 }
  await page.evaluate(() => window.__sketchly?.resetRedrawStats())
  await page.keyboard.press('v')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 200, from.y + 100, { steps: STEPS })
  await page.mouse.up()
  await expect
    .poll(() => page.evaluate(() => window.__sketchly?.board.getShapes().find((s) => s.x === 760)?.x))
    .toBe(760)
  const drag = await measure(page)

  // The incrementally repainted canvas must match a full repaint of the same state, pixel for pixel.
  const pixelsAfterDrag = await canvasPixels(page)
  await page.evaluate(() => window.__sketchly?.repaintAll())
  await expect.poll(() => canvasPixels(page)).toBe(pixelsAfterDrag)

  await page.evaluate(() => window.__sketchly?.resetRedrawStats())
  await page.mouse.move(box.x + 300, box.y + 300)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(box.x + 300 + 200, box.y + 300, { steps: STEPS })
  await page.mouse.up({ button: 'middle' })
  const fullPan = await measure(page)

  const report = {
    shapes: SHAPES,
    dragPaints: drag.paints,
    dragFullPaints: drag.fullPaints,
    dragAverageMs: Number(drag.averageMs.toFixed(3)),
    dragMaxMs: Number(drag.maxMs.toFixed(3)),
    dragLastShapesDrawn: drag.lastShapesDrawn,
    fullPaints: fullPan.paints,
    fullAverageMs: Number(fullPan.averageMs.toFixed(3)),
    fullMaxMs: Number(fullPan.maxMs.toFixed(3)),
  }
  console.log('perf', JSON.stringify(report))
  test.info().annotations.push({ type: 'perf', description: JSON.stringify(report) })

  expect(drag.paints).toBeGreaterThan(0)
  // Dragging repaints only the changed region: no full repaints, and only the dragged Shape drawn.
  expect(drag.fullPaints).toBe(0)
  expect(drag.lastShapesDrawn).toBeLessThan(50)
  // One 60 fps frame is 16.7 ms; the repaint must fit well inside it.
  expect(drag.averageMs).toBeLessThan(16.7)
})
