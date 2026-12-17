import { expect, test, pinIdentity, type Page, type TestIdentity } from './fixtures'
import { canvasBox, createBoard as createBoardWith } from './support'

const ALICE: TestIdentity = { name: 'Alice', colour: '#e4572e' }
const BOB: TestIdentity = { name: 'Bob', colour: '#17a2b8' }

/** This spec sets its own identities, so the default one must not be stored. */
test.use({ identity: null })

/** A Preview as another tab sees it through Presence (only the fields these tests read). */
interface SeenPreview {
  readonly kind: string
  readonly seq: number
  readonly shapes?: readonly { id: string; x: number; y: number; width: number; height: number }[]
  readonly points?: readonly (readonly number[])[]
}

interface SeenShape {
  readonly id: string
  readonly kind: string
  readonly x: number
  readonly y: number
}

/** Alice's Preview as seen by this tab, or null when there is none. */
function previewOf(page: Page, name: string): Promise<SeenPreview | null> {
  return page.evaluate((who) => {
    const remote = window.__sketchly?.presence?.remotes().find((r) => r.name === who)
    return remote?.preview ? (JSON.parse(JSON.stringify(remote.preview)) as SeenPreview) : null
  }, name)
}

/** The Shapes this tab's Board holds, reduced to what these tests compare. */
function boardShapes(page: Page): Promise<SeenShape[]> {
  return page.evaluate(() =>
    (window.__sketchly?.board.getShapes() ?? []).map((shape) => ({ id: shape.id, kind: shape.kind, x: shape.x, y: shape.y })),
  )
}

/** RGB of the canvas pixel at a canvas-relative CSS-pixel point (the device pixel ratio is applied here). */
async function pixelAt(page: Page, x: number, y: number): Promise<[number, number, number]> {
  return page.evaluate(
    ([px, py]) => {
      const canvas = document.querySelector('canvas[data-testid="board-canvas"]') as HTMLCanvasElement
      const ratio = window.devicePixelRatio || 1
      const data = canvas.getContext('2d')?.getImageData(Math.round(px * ratio), Math.round(py * ratio), 1, 1).data
      return data ? [data[0], data[1], data[2]] : [0, 0, 0]
    },
    [x, y] as const,
  ) as Promise<[number, number, number]>
}

function isAliceColour(rgb: [number, number, number]): boolean {
  return rgb.every((channel, i) => Math.abs(channel - [0xe4, 0x57, 0x2e][i]!) <= 40)
}

/** Two tabs on one Board: Alice (tab A) and Bob (tab B), both connected. */
async function twoTabs(browser: import('@playwright/test').Browser) {
  const contextA = await browser.newContext()
  await pinIdentity(contextA, ALICE)
  const pageA = await contextA.newPage()
  const contextB = await browser.newContext()
  await pinIdentity(contextB, BOB)
  const pageB = await contextB.newPage()
  const editUrl = await createBoardWith(pageA)
  await pageB.goto(editUrl)
  await expect(pageB.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  return { contextA, contextB, pageA, pageB }
}

/** Alice creates a rectangle at (100, 100) on her Board, selects it, and Bob sees it. */
async function selectedRectangle(pageA: Page, pageB: Page): Promise<string> {
  const id = await pageA.evaluate(() => {
    const hook = window.__sketchly
    if (!hook) throw new Error('no test hook')
    return hook.board.createShape({ kind: 'rectangle', x: 100, y: 100, width: 120, height: 60 })
  })
  await expect.poll(async () => (await boardShapes(pageB)).length).toBe(1)
  const box = await canvasBox(pageA)
  await pageA.mouse.click(box.x + 160, box.y + 130)
  await expect.poll(() => pageA.evaluate(() => window.__sketchly?.selectedIds())).toEqual([id])
  return id
}

test('tab B sees tab A drag Preview before release, the Board only changes on release', async ({ browser }) => {
  const { contextA, contextB, pageA, pageB } = await twoTabs(browser)
  try {
    const id = await selectedRectangle(pageA, pageB)

    // Alice drags the rectangle 100 right and 50 down, and holds the mouse there.
    const box = await canvasBox(pageA)
    await pageA.mouse.move(box.x + 160, box.y + 130)
    await pageA.mouse.down()
    await pageA.mouse.move(box.x + 260, box.y + 180, { steps: 5 })

    await expect
      .poll(() => previewOf(pageB, 'Alice'))
      .toMatchObject({ kind: 'shapes', shapes: [{ id, x: 200, y: 150, width: 120, height: 60 }] })

    // The Board has not changed on either tab: the Preview is only an overlay.
    expect((await boardShapes(pageB)).find((s) => s.id === id)).toMatchObject({ x: 100, y: 100 })
    expect((await boardShapes(pageA)).find((s) => s.id === id)).toMatchObject({ x: 100, y: 100 })

    // The pointer is still, but Alice keeps refreshing the Preview, so Bob's copy stays current.
    const seen = (await previewOf(pageB, 'Alice'))?.seq ?? 0
    await expect.poll(async () => ((await previewOf(pageB, 'Alice'))?.seq ?? 0) > seen, { timeout: 3000 }).toBe(true)

    await pageA.mouse.up()
    await expect.poll(() => previewOf(pageB, 'Alice')).toBeNull()
    await expect.poll(async () => (await boardShapes(pageB)).find((s) => s.id === id)).toMatchObject({ x: 200, y: 150 })
  } finally {
    await contextA.close().catch(() => undefined)
    await contextB.close().catch(() => undefined)
  }
})

test('tab B sees an in-progress freehand stroke from tab A before release, then the Commit', async ({ browser }) => {
  const { contextA, contextB, pageA, pageB } = await twoTabs(browser)
  try {
    await pageA.keyboard.press('p')
    const box = await canvasBox(pageA)
    await pageA.mouse.move(box.x + 300, box.y + 300)
    await pageA.mouse.down()
    await pageA.mouse.move(box.x + 400, box.y + 350, { steps: 5 })

    await expect.poll(async () => (await previewOf(pageB, 'Alice'))?.points?.length ?? 0).toBeGreaterThanOrEqual(2)
    const preview = await previewOf(pageB, 'Alice')
    expect(preview?.kind).toBe('stroke')
    // No stroke has been written to the Board yet.
    expect((await boardShapes(pageB)).filter((s) => s.kind === 'freehand')).toHaveLength(0)

    // The stroke is on Bob's canvas, drawn in Alice's colour, along the path Alice has drawn so far.
    await expect
      .poll(async () => {
        const probes = await Promise.all([
          pixelAt(pageB, 340, 320),
          pixelAt(pageB, 360, 330),
          pixelAt(pageB, 380, 340),
        ])
        return probes.some(isAliceColour)
      })
      .toBe(true)
    expect(isAliceColour(await pixelAt(pageB, 360, 390))).toBe(false)

    await pageA.mouse.up()
    await expect.poll(async () => (await boardShapes(pageB)).filter((s) => s.kind === 'freehand')).toHaveLength(1)
    await expect.poll(() => previewOf(pageB, 'Alice')).toBeNull()
  } finally {
    await contextA.close().catch(() => undefined)
    await contextB.close().catch(() => undefined)
  }
})

test('a Preview whose sender stops refreshing is hidden on Bob’s screen within about six seconds', async ({ browser }) => {
  const { contextA, contextB, pageA, pageB } = await twoTabs(browser)
  try {
    const id = await selectedRectangle(pageA, pageB)
    const box = await canvasBox(pageA)
    await pageA.mouse.move(box.x + 160, box.y + 130)
    await pageA.mouse.down()
    await pageA.mouse.move(box.x + 260, box.y + 180, { steps: 5 })
    await expect.poll(() => previewOf(pageB, 'Alice')).not.toBeNull()

    // Alice's tab stops publishing mid-gesture: nothing refreshes her Preview any more.
    await pageA.evaluate(() => window.__sketchly?.presence?.pausePublishing(true))
    const frozenAt = Date.now()
    await expect.poll(() => previewOf(pageB, 'Alice'), { timeout: 8000 }).toBeNull()
    const hiddenAfter = Date.now() - frozenAt
    expect(hiddenAfter).toBeGreaterThanOrEqual(4000)
    expect(hiddenAfter).toBeLessThanOrEqual(7000)

    // Alice's Board is still the committed one until she releases, and Bob's has not moved.
    expect((await boardShapes(pageB)).find((s) => s.id === id)).toMatchObject({ x: 100, y: 100 })

    await pageA.mouse.up()
    await expect.poll(async () => (await boardShapes(pageB)).find((s) => s.id === id)).toMatchObject({ x: 200, y: 150 })
  } finally {
    await contextA.close().catch(() => undefined)
    await contextB.close().catch(() => undefined)
  }
})

test('a Preview is removed from Bob’s screen when Alice leaves mid-gesture', async ({ browser }) => {
  const { contextA, contextB, pageA, pageB } = await twoTabs(browser)
  try {
    const id = await selectedRectangle(pageA, pageB)
    const box = await canvasBox(pageA)
    await pageA.mouse.move(box.x + 160, box.y + 130)
    await pageA.mouse.down()
    await pageA.mouse.move(box.x + 260, box.y + 180, { steps: 5 })
    await expect.poll(() => previewOf(pageB, 'Alice')).not.toBeNull()

    await contextA.close()
    await expect.poll(() => previewOf(pageB, 'Alice')).toBeNull()
    // The uncommitted move never reached the Board.
    expect((await boardShapes(pageB)).find((s) => s.id === id)).toMatchObject({ x: 100, y: 100 })
  } finally {
    await contextA.close().catch(() => undefined)
    await contextB.close().catch(() => undefined)
  }
})
