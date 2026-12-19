import { expect, test, type Page } from './fixtures'
import { canvasBox, createBoard } from './support'

/** Stored points of every freehand Shape on the page's copy of the Board. */
async function strokes(page: Page): Promise<number[][][] | undefined> {
  return page.evaluate(() =>
    window.__sketchly?.board
      .getShapes()
      .flatMap((shape) => (shape.kind === 'freehand' ? [shape.points.map((point) => [...point])] : [])),
  )
}

test('a freehand stroke drawn in one tab appears in another tab and survives reload', async ({ page, browser }) => {
  const editUrl = await createBoard(page)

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

test('pen pressure is stored with each point of a stroke', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  await page.keyboard.press('p')

  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  // Real pen input from the browser (CDP Input.dispatchMouseEvent with pointerType 'pen' and force),
  // so the pointer events the app sees are genuine pen events with pressure.
  const cdp = await page.context().newCDPSession(page)
  const steps = 9
  const at = (i: number) => ({ x: box.x + 40 + i * 20, y: box.y + 200 })
  const pressureAt = (i: number) => Math.round((0.1 + (0.8 * i) / (steps - 1)) * 100) / 100

  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', ...at(0), button: 'left', buttons: 1, clickCount: 1,
    pointerType: 'pen', force: pressureAt(0),
  })
  for (let i = 1; i < steps; i++) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved', ...at(i), button: 'left', buttons: 1,
      pointerType: 'pen', force: pressureAt(i),
    })
  }
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', ...at(steps - 1), button: 'left', buttons: 0, clickCount: 1,
    pointerType: 'pen', force: 0,
  })

  await expect.poll(() => strokes(page)).toHaveLength(1)
  const drawn = await strokes(page)
  const pressures = (drawn?.[0] ?? []).map(([, , pressure]) => pressure)
  expect(pressures.length).toBeGreaterThanOrEqual(steps)
  expect(Math.min(...pressures)).toBeCloseTo(0.1, 2)
  expect(Math.max(...pressures)).toBeCloseTo(0.9, 2)
  // Pressure rises across the stroke, as it was drawn.
  expect(pressures[pressures.length - 1]).toBeGreaterThan(pressures[0])
})

test('a stroke that doubles back inside the area it already covers is painted while drawing', async ({ page }) => {
  await createBoard(page)
  await page.keyboard.press('p')
  const box = await canvasBox(page)
  const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y })
  /** Distance in CSS pixels from a canvas point to the nearest dark ink within 30 px, or null for none. */
  const inkNear = (x: number, y: number) =>
    page.evaluate(
      async ({ x, y }) => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const canvas = document.querySelector('canvas[data-testid="board-canvas"]') as HTMLCanvasElement
        const k = canvas.width / canvas.getBoundingClientRect().width
        const size = Math.round(60 * k)
        const data = canvas.getContext('2d')!.getImageData(Math.round((x - 30) * k), Math.round((y - 30) * k), size, size)
        let best: number | null = null
        for (let j = 0; j < size; j++) {
          for (let i = 0; i < size; i++) {
            const o = (j * size + i) * 4
            if (data.data[o + 3] > 0 && data.data[o] < 120) {
              const d = Math.hypot(i / k - 30, j / k - 30)
              if (best === null || d < best) best = d
            }
          }
        }
        return best
      },
      { x, y },
    )

  const start = at(100, 100)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (const [x, y] of [[250, 100], [400, 100], [400, 250], [400, 400]]) {
    const point = at(x, y)
    await page.mouse.move(point.x, point.y)
  }
  // Snap back inside the box the stroke already covers: the box does not grow, the new ink must still show.
  const back = at(250, 300)
  await page.mouse.move(back.x, back.y)
  expect(await inkNear(250, 300)).not.toBeNull()
  expect(await inkNear(250, 300)).toBeLessThanOrEqual(2)
  await page.mouse.up()
})
