/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import type { Browser } from '@playwright/test'
import { expect, test, type Page } from './fixtures'
import { canvasBox, copyViewLink, createBoard, openExport } from './support'

/** Shapes of every kind, a bound arrow, and text with XML-significant characters. */
async function drawEveryKind(page: Page): Promise<void> {
  await page.evaluate(() => {
    const board = window.__sketchly?.board
    if (!board) throw new Error('no board hook')
    const rect = board.createShape({
      kind: 'rectangle',
      x: 40,
      y: 40,
      width: 120,
      height: 80,
      strokeColor: '#e03131',
      fillColor: '#ffc9c9',
      strokeWidth: 2,
    })
    board.createShape({ kind: 'ellipse', x: 200, y: 40, width: 120, height: 80, strokeColor: '#1971c2', fillColor: 'transparent', strokeWidth: 2 })
    board.createShape({
      kind: 'freehand',
      points: [
        [40, 200, 0.5],
        [120, 240, 0.5],
        [200, 210, 0.5],
      ],
      strokeColor: '#2f9e44',
      strokeWidth: 3,
    })
    const text = board.createShape({ kind: 'text', x: 360, y: 40, width: 220, height: 40, fontSize: 20, strokeColor: '#1e1e1e' })
    board.insertText(text, 0, 'Notes <&> more')
    const sticky = board.createShape({
      kind: 'sticky',
      x: 360,
      y: 140,
      width: 140,
      height: 120,
      stickyColor: '#ffec99',
      strokeColor: '#1e1e1e',
      fontSize: 20,
    })
    board.insertText(sticky, 0, 'Sticky note')
    board.createArrow({
      start: { type: 'bound', shapeId: rect, ax: 1, ay: 0.5, x: 160, y: 80 },
      end: { type: 'free', x: 300, y: 300 },
      strokeColor: '#6741d9',
      strokeWidth: 2,
    })
  })
}

/** Click Export and return the bytes of the file the browser downloads. */
async function downloadExport(page: Page): Promise<Buffer> {
  await openExport(page)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-download').click()])
  const path = await download.path()
  return readFile(path)
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

async function openViewerPage(browser: Browser, viewUrl: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(viewUrl)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await expect.poll(() => page.evaluate(() => window.__sketchly?.board.getShapes().length)).toBeGreaterThan(0)
  return { page, close: () => context.close() }
}

test('PNG and SVG downloads are produced and are non-empty', async ({ page }) => {
  await createBoard(page)
  await drawEveryKind(page)

  await openExport(page)
  await page.getByTestId('export-format').selectOption('svg')
  const svg = await downloadExport(page)
  expect(svg.length).toBeGreaterThan(0)
  expect(svg.toString('utf8')).toContain('<svg ')

  await page.getByTestId('export-format').selectOption('png')
  const png = await downloadExport(page)
  expect(png.length).toBeGreaterThan(0)
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
})

test('the 2x PNG has double the pixel width and height of the 1x PNG', async ({ page }) => {
  await createBoard(page)
  await drawEveryKind(page)

  await openExport(page)
  const one = pngSize(await downloadExport(page))
  await page.getByTestId('export-scale').selectOption('2')
  const two = pngSize(await downloadExport(page))

  expect(one.width).toBeGreaterThan(0)
  expect(two).toEqual({ width: one.width * 2, height: one.height * 2 })
})

test('the SVG has one element per Shape kind and escapes its text', async ({ page }) => {
  await createBoard(page)
  await drawEveryKind(page)
  await openExport(page)
  await page.getByTestId('export-format').selectOption('svg')
  const svg = (await downloadExport(page)).toString('utf8')

  const counts = await page.evaluate((markup) => {
    const doc = new DOMParser().parseFromString(markup, 'image/svg+xml')
    return {
      parseError: doc.getElementsByTagName('parsererror').length,
      rect: doc.querySelectorAll('rect').length,
      ellipse: doc.querySelectorAll('ellipse').length,
      path: doc.querySelectorAll('path').length,
      line: doc.querySelectorAll('line').length,
      polygon: doc.querySelectorAll('polygon').length,
      text: [...doc.querySelectorAll('text')].map((node) => node.textContent),
    }
  }, svg)

  expect(counts.parseError).toBe(0)
  expect(counts.ellipse).toBe(1)
  expect(counts.path).toBe(1)
  expect(counts.line).toBe(1) // bound arrow shaft
  expect(counts.polygon).toBe(1) // arrowhead
  expect(counts.rect).toBe(3) // the rectangle, the sticky note, and the default white background
  expect(counts.text).toEqual(['Notes <&> more', 'Sticky note'])
})

test('with a Shape selected, the export covers only the selection', async ({ page }) => {
  await createBoard(page)
  await drawEveryKind(page)
  const box = await canvasBox(page)
  // Select the rectangle by clicking inside it (Board and canvas coordinates coincide at the default camera).
  await page.mouse.click(box.x + 100, box.y + 80)
  await expect.poll(() => page.evaluate(() => window.__sketchly?.selectedIds().length)).toBe(1)

  await openExport(page)
  await page.getByTestId('export-format').selectOption('svg')
  const svg = (await downloadExport(page)).toString('utf8')
  expect(svg).toContain('#e03131')
  expect(svg).not.toContain('#1971c2')
  expect(svg).not.toContain('#6741d9')
  expect(svg).not.toContain('Sticky note')
})

test('a Viewer can export the Board they are watching', async ({ page, browser }) => {
  await createBoard(page)
  await drawEveryKind(page)
  const viewUrl = await copyViewLink(page)

  const viewer = await openViewerPage(browser, viewUrl)
  try {
    const png = await downloadExport(viewer.page)
    expect(pngSize(png).width).toBeGreaterThan(0)
    expect(png.length).toBeGreaterThan(0)
  } finally {
    await viewer.close()
  }
})

test('an empty Board disables Export and says why', async ({ page }) => {
  await createBoard(page)
  await openExport(page)
  await expect(page.getByTestId('export-download')).toBeDisabled()
  await expect(page.getByTestId('export-hint')).toBeVisible()
})
