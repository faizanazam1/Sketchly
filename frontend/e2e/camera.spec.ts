import { expect, test } from './fixtures'
import type { CDPSession } from '@playwright/test'
import { allShapes, cameraOf, canvasBox, createBoard, drag, shapeCount } from './support'

test('Ctrl+wheel zooms about the cursor, and a rectangle drawn after zooming lands at its Board coordinates', async ({
  page,
}) => {
  await createBoard(page)
  const box = await canvasBox(page)
  await page.mouse.move(box.x + 300, box.y + 200)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -200)
  await page.keyboard.up('Control')
  await expect.poll(async () => (await cameraOf(page))?.zoom ?? 1).toBeGreaterThan(1.2)

  const camera = await cameraOf(page)
  if (!camera) throw new Error('no camera hook')
  // The Board point under the cursor (canvas-relative 300, 200) did not move.
  expect(camera.x + 300 / camera.zoom).toBeCloseTo(300, 6)
  expect(camera.y + 200 / camera.zoom).toBeCloseTo(200, 6)

  await page.keyboard.press('r')
  await drag(page, { x: 400, y: 300 }, { x: 500, y: 350 })
  await expect.poll(() => shapeCount(page)).toBe(1)
  const [shape] = (await allShapes(page)) ?? []
  expect(shape.x).toBeCloseTo(camera.x + 400 / camera.zoom, 3)
  expect(shape.y).toBeCloseTo(camera.y + 300 / camera.zoom, 3)
  expect(shape.width).toBeCloseTo(100 / camera.zoom, 3)
  expect(shape.height).toBeCloseTo(50 / camera.zoom, 3)
})

test('a plain wheel pans, Space+drag and middle-drag pan, and no camera change reaches another tab', async ({
  page,
  browser,
}) => {
  const editUrl = await createBoard(page)
  const otherContext = await browser.newContext()
  try {
    const other = await otherContext.newPage()
    await other.goto(editUrl)
    await expect(other.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
    const untouched = await cameraOf(other)

    const box = await canvasBox(page)
    await page.mouse.move(box.x + 300, box.y + 200)
    await page.mouse.wheel(40, 60)
    await expect.poll(async () => (await cameraOf(page))?.y).toBeCloseTo(60, 6)
    expect((await cameraOf(page))?.x).toBeCloseTo(40, 6)

    await page.keyboard.down('Space')
    await drag(page, { x: 300, y: 200 }, { x: 200, y: 150 }, 5)
    await page.keyboard.up('Space')
    await expect.poll(async () => (await cameraOf(page))?.x).toBeCloseTo(140, 6)
    expect((await cameraOf(page))?.y).toBeCloseTo(110, 6)

    await page.mouse.move(box.x + 300, box.y + 200)
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(box.x + 350, box.y + 200, { steps: 5 })
    await page.mouse.up({ button: 'middle' })
    await expect.poll(async () => (await cameraOf(page))?.x).toBeCloseTo(90, 6)

    expect(await cameraOf(other)).toEqual(untouched)
  } finally {
    await otherContext.close()
  }
})

test.describe('touch and pen', () => {
  test.use({ hasTouch: true })

  type TouchPoint = { x: number; y: number }

  async function touch(
    client: CDPSession,
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: readonly TouchPoint[],
  ): Promise<void> {
    await client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((point, id) => ({ x: point.x, y: point.y, id })),
    })
  }

  test('two fingers pinch-zoom and pan the camera', async ({ page }) => {
    await createBoard(page)
    const client = await page.context().newCDPSession(page)
    const box = await canvasBox(page)
    const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y })

    await touch(client, 'touchStart', [at(300, 200)])
    await touch(client, 'touchStart', [at(300, 200), at(400, 200)])
    for (let step = 1; step <= 5; step += 1) {
      const t = step / 5
      const spread = 50 * t
      const shift = 40 * t
      await touch(client, 'touchMove', [at(300 - spread + shift, 200), at(400 + spread + shift, 200)])
    }
    await touch(client, 'touchEnd', [])

    await expect.poll(async () => (await cameraOf(page))?.zoom ?? 1).toBeCloseTo(2, 2)
    const camera = await cameraOf(page)
    // The midpoint started at canvas (350, 200) and moved 40px right; at zoom 2 it is (390, 200).
    expect(camera?.x).toBeCloseTo(350 - 390 / 2, 1)
  })

  test('a second finger cancels a one-finger drawing without a Commit', async ({ page }) => {
    await createBoard(page)
    const client = await page.context().newCDPSession(page)
    const box = await canvasBox(page)
    const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y })

    await page.keyboard.press('r')
    await touch(client, 'touchStart', [at(100, 100)])
    await touch(client, 'touchMove', [at(160, 130)])
    await touch(client, 'touchMove', [at(220, 160)])
    await touch(client, 'touchStart', [at(220, 160), at(320, 160)])
    await touch(client, 'touchMove', [at(200, 160), at(340, 160)])
    await touch(client, 'touchEnd', [])

    await expect.poll(async () => (await cameraOf(page))?.zoom ?? 1).toBeGreaterThan(1)
    expect(await shapeCount(page)).toBe(0)
  })

  test('one finger draws a rectangle with the active tool', async ({ page }) => {
    await createBoard(page)
    const client = await page.context().newCDPSession(page)
    const box = await canvasBox(page)
    const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y })

    await page.keyboard.press('r')
    await touch(client, 'touchStart', [at(100, 100)])
    for (let step = 1; step <= 4; step += 1) {
      await touch(client, 'touchMove', [at(100 + 30 * step, 100 + 15 * step)])
    }
    await touch(client, 'touchEnd', [])

    await expect.poll(() => shapeCount(page)).toBe(1)
    const [shape] = (await allShapes(page)) ?? []
    expect(shape).toMatchObject({ kind: 'rectangle', x: 100, y: 100, width: 120, height: 60 })
  })

  test('a finger tap selects a rectangle with the Select tool', async ({ page }) => {
    await createBoard(page)
    const client = await page.context().newCDPSession(page)
    const box = await canvasBox(page)
    const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y })

    await page.keyboard.press('r')
    await touch(client, 'touchStart', [at(100, 100)])
    await touch(client, 'touchMove', [at(220, 160)])
    await touch(client, 'touchEnd', [])
    await expect.poll(() => shapeCount(page)).toBe(1)

    await page.keyboard.press('v')
    await touch(client, 'touchStart', [at(160, 130)])
    await touch(client, 'touchEnd', [])
    await expect.poll(() => page.evaluate(() => window.__sketchly?.selectedIds().length)).toBe(1)
  })

  test('a pen draws a rectangle with the active tool', async ({ page }) => {
    await createBoard(page)
    const client = await page.context().newCDPSession(page)
    const box = await canvasBox(page)

    await page.keyboard.press('r')
    await client.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: box.x + 150,
      y: box.y + 120,
      button: 'left',
      buttons: 1,
      clickCount: 1,
      pointerType: 'pen',
    })
    for (let step = 1; step <= 4; step += 1) {
      await client.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: box.x + 150 + 40 * step,
        y: box.y + 120 + 20 * step,
        button: 'left',
        buttons: 1,
        pointerType: 'pen',
      })
    }
    await client.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: box.x + 310,
      y: box.y + 200,
      button: 'left',
      buttons: 0,
      clickCount: 1,
      pointerType: 'pen',
    })

    await expect.poll(() => shapeCount(page)).toBe(1)
    const [shape] = (await allShapes(page)) ?? []
    expect(shape).toMatchObject({ kind: 'rectangle', x: 150, y: 120, width: 160, height: 80 })
  })
})
