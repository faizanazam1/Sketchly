import { expect, test, type Page } from './fixtures'
import { allShapes, canvasBox, createBoard, drag } from './support'

/** Whether a reddish pixel is painted within a few pixels of a canvas point (CSS pixels). */
async function redNear(page: Page, at: { x: number; y: number }): Promise<boolean> {
  return page.evaluate(async ({ x, y }) => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    const canvas = document.querySelector('canvas[data-testid="board-canvas"]') as HTMLCanvasElement
    const scale = canvas.width / canvas.getBoundingClientRect().width
    const size = Math.ceil(8 * scale)
    const data = canvas
      .getContext('2d')!
      .getImageData(Math.round((x - 4) * scale), Math.round((y - 4) * scale), size, size).data
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]]
      if (a > 128 && r > 150 && g < 110 && b < 110) return true
    }
    return false
  }, at)
}

test('every extra shape can be picked from the shapes menu and drawn', async ({ page }) => {
  await createBoard(page)
  const kinds = ['diamond', 'triangle', 'hexagon', 'star', 'cloud', 'heart'] as const
  for (const [index, kind] of kinds.entries()) {
    await page.getByTestId('tool-more-shapes').click()
    await page.getByTestId(`tool-${kind}`).click()
    await expect(page.getByTestId('tool-more-shapes')).toHaveAttribute('aria-pressed', 'true')
    const x = 80 + (index % 3) * 160
    const y = 90 + Math.floor(index / 3) * 150
    await drag(page, { x, y }, { x: x + 110, y: y + 100 })
  }
  await expect.poll(async () => (await allShapes(page))?.map((shape) => shape.kind)).toEqual([...kinds])
})

test('the shape shortcuts choose the shape tools and the line tool draws a line', async ({ page }) => {
  await createBoard(page)
  await page.keyboard.press('d')
  await expect(page.getByTestId('tool-more-shapes')).toHaveAccessibleName(/Diamond/)
  await page.keyboard.press('k')
  await expect(page.getByTestId('tool-more-shapes')).toHaveAccessibleName(/Star/)
  await drag(page, { x: 100, y: 100 }, { x: 200, y: 200 })

  await page.keyboard.press('l')
  await expect(page.getByTestId('tool-line')).toHaveAttribute('aria-pressed', 'true')
  await drag(page, { x: 300, y: 300 }, { x: 450, y: 320 })

  await expect.poll(async () => (await allShapes(page))?.map((shape) => shape.kind)).toEqual(['star', 'arrow'])
  const shapes = await allShapes(page)
  expect(shapes?.[1]).toMatchObject({ kind: 'arrow', arrowheads: 'none' })
})

test('while dragging, the new shape is drawn in its chosen style', async ({ page }) => {
  await createBoard(page)
  await page.keyboard.press('r')
  // With a drawing tool active, the style panel sets the style of new Shapes.
  await page.getByTestId('stroke-red').click()
  await page.getByTestId('width-4').click()

  const box = await canvasBox(page)
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, box.y + 250, { steps: 6 })
  // Mid-drag: the left edge is already painted red, not as a placeholder box.
  await expect.poll(() => redNear(page, { x: 100, y: 175 })).toBe(true)
  await page.mouse.up()

  await expect.poll(async () => (await allShapes(page))?.[0]).toMatchObject({
    kind: 'rectangle',
    strokeColor: '#e03131',
    strokeWidth: 4,
  })
})

test('a colour from the full palette or a custom hex colour is applied to the selection', async ({ page }) => {
  await createBoard(page)
  await page.keyboard.press('r')
  await drag(page, { x: 100, y: 100 }, { x: 240, y: 180 })
  await page.keyboard.press('v')
  await drag(page, { x: 170, y: 140 }, { x: 170, y: 140 })

  await page.getByTestId('stroke-more').click()
  await page.getByTestId('stroke-palette-teal').click()
  await expect.poll(async () => (await allShapes(page))?.[0]?.strokeColor).toBe('#0c8599')

  await page.getByTestId('fill-more').click()
  await page.getByTestId('fill-hex').fill('#12ab34')
  await page.getByTestId('fill-hex').press('Enter')
  await expect.poll(async () => (await allShapes(page))?.[0]?.fillColor).toBe('#12ab34')
  // The custom colour shows on the "more" swatch, pressed.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('fill-more')).toHaveAttribute('aria-pressed', 'true')
})

test('an arrow can be given heads at both ends', async ({ page }) => {
  await createBoard(page)
  await page.keyboard.press('a')
  await page.getByTestId('arrowheads-both').click()
  await drag(page, { x: 100, y: 300 }, { x: 400, y: 300 })
  await expect.poll(async () => (await allShapes(page))?.[0]).toMatchObject({ kind: 'arrow', arrowheads: 'both' })

  await page.keyboard.press('v')
  await drag(page, { x: 250, y: 300 }, { x: 250, y: 300 })
  await page.getByTestId('arrowheads-none').click()
  await expect.poll(async () => (await allShapes(page))?.[0]).toMatchObject({ arrowheads: 'none' })
})
