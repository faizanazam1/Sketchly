import { test, expect } from '@playwright/test'
import { canvasBox, canvasPixels, createBoard, drag, repaintAllAndWait, shapeCount } from './support'

/** Canvas-relative points of a wavy freehand path. */
function wavePoints(count: number, startX: number, startY: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => ({
    x: startX + i * 6,
    y: startY + Math.sin(i / 4) * 40,
  }))
}

test('incremental repaint of a freehand stroke matches a full repaint, while drawing and after dragging', async ({
  page,
}) => {
  await createBoard(page)
  const box = await canvasBox(page)
  const path = wavePoints(50, 120, 220)

  // While the stroke is still being drawn, its draft overlay must repaint correctly.
  await page.keyboard.press('p')
  await page.mouse.move(box.x + path[0].x, box.y + path[0].y)
  await page.mouse.down()
  for (const point of path.slice(1, 35)) {
    await page.mouse.move(box.x + point.x, box.y + point.y, { steps: 2 })
  }
  const draftIncremental = await canvasPixels(page)
  await repaintAllAndWait(page)
  expect(await canvasPixels(page)).toBe(draftIncremental)

  for (const point of path.slice(35)) {
    await page.mouse.move(box.x + point.x, box.y + point.y, { steps: 2 })
  }
  await page.mouse.up()
  await expect.poll(() => shapeCount(page)).toBe(1)

  // A finished stroke, selected and dragged: the dirty regions must cover its painted outline.
  const strokeIncremental = await canvasPixels(page)
  await repaintAllAndWait(page)
  expect(await canvasPixels(page)).toBe(strokeIncremental)

  await page.keyboard.press('v')
  await drag(page, { x: path[20].x, y: path[20].y }, { x: path[20].x + 90, y: path[20].y - 60 }, 30)
  await expect
    .poll(() => page.evaluate(() => window.__sketchly?.board.getShapes()[0]?.x))
    .toBeGreaterThan(path[0].x + 60)
  const draggedIncremental = await canvasPixels(page)
  await repaintAllAndWait(page)
  expect(await canvasPixels(page)).toBe(draggedIncremental)
})
