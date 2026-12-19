/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from './fixtures'
import { canvasBox, createBoard, openExport } from './support'

/** The colour of one pixel of a PNG, read by the browser. */
async function pixelOf(page: Page, png: Buffer, x: number, y: number): Promise<[number, number, number]> {
  return page.evaluate(
    async ({ data, x, y }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data
      return [r, g, b] as [number, number, number]
    },
    { data: png.toString('base64'), x, y },
  )
}

function close(a: readonly number[], b: readonly number[], tolerance = 4): boolean {
  return a.every((channel, index) => Math.abs(channel - b[index]) <= tolerance)
}

test('the theme switch cycles system, light and dark, and is kept after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const toggle = page.getByTestId('theme-toggle')
  await expect(toggle).toHaveAttribute('data-preference', 'system')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  await toggle.click()
  await expect(toggle).toHaveAttribute('data-preference', 'light')
  await toggle.click()
  await expect(toggle).toHaveAttribute('data-preference', 'dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByTestId('theme-toggle').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('"system" follows the device theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('dark mode leaves stored colours alone, and a dark export matches the screen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await createBoard(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.evaluate(() => {
    window.__sketchly?.board.createShape({
      kind: 'rectangle',
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      strokeColor: '#1e1e1e',
      fillColor: '#ffc9c9',
      strokeWidth: 2,
    })
  })
  await expect
    .poll(() => page.evaluate(() => window.__sketchly?.board.getShapes()[0]?.fillColor))
    .toBe('#ffc9c9')

  // On screen: the middle of the fill, as the dark filter shows it.
  const box = await canvasBox(page)
  const camera = await page.evaluate(() => window.__sketchly?.camera())
  if (!camera) throw new Error('no camera')
  const screen = await page.screenshot({
    clip: { x: box.x + (200 - camera.x) * camera.zoom, y: box.y + (160 - camera.y) * camera.zoom, width: 1, height: 1 },
  })
  const onScreen = await pixelOf(page, screen, 0, 0)
  // Dark: a light pink fill shows as a deep rose, not as the stored pastel.
  expect(onScreen[0] + onScreen[1] + onScreen[2]).toBeLessThan(3 * 128)

  // The export offers the screen's theme first; its fill pixel equals the screen's.
  await openExport(page)
  await expect(page.getByTestId('export-theme')).toHaveValue('dark')
  await page.getByTestId('export-format').selectOption('png')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-download').click()])
  const png = await readFile(await download.path())
  const exported = await pixelOf(page, png, 110, 70)
  expect(close(exported, onScreen), `export ${exported} vs screen ${onScreen}`).toBe(true)

  // The same Board exported light has the stored colour.
  await page.getByTestId('export-theme').selectOption('light')
  const [lightDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-download').click()])
  const lightPng = await readFile(await lightDownload.path())
  expect(close(await pixelOf(page, lightPng, 110, 70), [0xff, 0xc9, 0xc9], 1)).toBe(true)
})
