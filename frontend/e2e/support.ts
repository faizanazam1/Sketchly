import { expect, type Page } from '@playwright/test'

export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Create a Board in a fresh page and return its Edit link. */
export async function createBoard(page: Page): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  await expect(page.getByTestId('edit-link')).toBeVisible()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  const url = await page.getByTestId('edit-link').getAttribute('href')
  if (!url) throw new Error('no Edit link')
  return url
}

/** The canvas's position on the page, in CSS pixels. */
export async function canvasBox(page: Page): Promise<Box> {
  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  return box
}

/** Press at a canvas-relative point, move in steps, release. */
export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 5,
): Promise<void> {
  const box = await canvasBox(page)
  await page.mouse.move(box.x + from.x, box.y + from.y)
  await page.mouse.down()
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps })
  await page.mouse.up()
}

export async function shapeCount(page: Page): Promise<number | undefined> {
  return page.evaluate(() => window.__sketchly?.board.getShapes().length)
}

export async function cameraOf(page: Page) {
  return page.evaluate(() => window.__sketchly?.camera())
}

export async function allShapes(page: Page) {
  return page.evaluate(() => window.__sketchly?.board.getShapes().map((shape) => ({ ...shape })))
}

/** The canvas as a PNG data URL, after one more frame, to compare two paints of the same state. */
export async function canvasPixels(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const canvas = document.querySelector('canvas[data-testid="board-canvas"]') as HTMLCanvasElement
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    return canvas.toDataURL()
  })
}

/** Paint everything on the next frame, as a reference for incremental paints. */
export async function repaintAllAndWait(page: Page): Promise<void> {
  await page.evaluate(() => window.__sketchly?.repaintAll())
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}
