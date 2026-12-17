import { expect, test, pinIdentity, type Page, type TestIdentity } from './fixtures'

const ALICE: TestIdentity = { name: 'Alice', colour: '#e4572e' }
const BOB: TestIdentity = { name: 'Bob', colour: '#17a2b8' }

/** This spec sets its own identities, so the default one must not be stored. */
test.use({ identity: null })

/** Create a Board from the home page and return its Edit link. */
async function createBoard(page: Page): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create Board' }).click()
  const editLink = page.getByTestId('edit-link')
  await expect(editLink).toBeVisible()
  const href = await editLink.getAttribute('href')
  if (!href) throw new Error('no edit link')
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
  return href
}

/** Canvas-relative point to page coordinates. */
async function pageXY(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId('board-canvas').boundingBox()
  if (!box) throw new Error('canvas has no layout box')
  return { x: box.x + x, y: box.y + y }
}

test('first visit asks for a name, and the name is remembered and can be changed', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await createBoard(page)

    const dialog = page.getByRole('dialog', { name: 'What should others call you?' })
    await expect(dialog).toBeVisible()
    await dialog.getByTestId('name-input').fill('  Ada  ')
    await dialog.getByTestId('name-save').click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByTestId('board-canvas')).toBeVisible()

    const stored = await page.evaluate(() => localStorage.getItem('sketchly.identity'))
    expect(JSON.parse(stored ?? '{}')).toMatchObject({ name: 'Ada' })
    await expect(page.getByTestId('own-name')).toHaveText('Ada')

    await page.reload()
    await expect(page.getByTestId('board-canvas')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.getByTestId('own-name').click()
    const rename = page.getByRole('dialog', { name: 'Change your name' })
    await rename.getByTestId('name-input').fill('Grace')
    await rename.getByTestId('name-save').click()
    await expect(page.getByTestId('own-name')).toHaveText('Grace')
    const renamed = await page.evaluate(() => localStorage.getItem('sketchly.identity'))
    expect(JSON.parse(renamed ?? '{}')).toMatchObject({ name: 'Grace' })
  } finally {
    await context.close()
  }
})

test('tab B sees tab A cursor and selection, and the people list shows both Participants', async ({ browser }) => {
  const contextA = await browser.newContext()
  await pinIdentity(contextA, ALICE)
  const pageA = await contextA.newPage()
  const contextB = await browser.newContext()
  await pinIdentity(contextB, BOB)
  const pageB = await contextB.newPage()
  try {
    const editUrl = await createBoard(pageA)
    await pageB.goto(editUrl)
    await expect(pageB.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')

    // Give Alice a Shape to select, then select it with a click.
    const shapeId = await pageA.evaluate(() => {
      const hook = window.__sketchly
      if (!hook) throw new Error('no test hook')
      return hook.board.createShape({ kind: 'rectangle', x: 100, y: 100, width: 120, height: 60 })
    })
    await expect.poll(() => pageB.evaluate(() => window.__sketchly?.board.getShapes().length)).toBe(1)
    const centre = await pageXY(pageA, 160, 130)
    await pageA.mouse.click(centre.x, centre.y)
    await expect.poll(() => pageA.evaluate(() => window.__sketchly?.selectedIds())).toEqual([shapeId])

    // Alice moves her pointer over the canvas at a known Board position.
    const target = await pageXY(pageA, 240, 180)
    await pageA.mouse.move(target.x, target.y, { steps: 4 })

    type Remote = { name: string; colour: string; cursor: { x: number; y: number } | null; selection: string[] }
    const remoteAlice = (): Promise<Remote | undefined> =>
      pageB.evaluate(
        () => window.__sketchly?.presence?.remotes().find((remote) => remote.name === 'Alice') as Remote | undefined,
      )

    // Intermediate steps are throttled, so wait for the final position rather than the first one.
    await expect
      .poll(async () => {
        const cursor = (await remoteAlice())?.cursor
        return cursor ? [Math.round(cursor.x), Math.round(cursor.y)] : null
      })
      .toEqual([240, 180])
    expect((await remoteAlice())?.colour).toBe(ALICE.colour)

    await expect.poll(async () => (await remoteAlice())?.selection).toEqual([shapeId])

    const peopleB = pageB.getByTestId('people-list').getByTestId('participant')
    await expect(peopleB).toHaveCount(2)
    await expect(peopleB.filter({ hasText: 'Alice' })).toHaveCount(1)
    await expect(pageA.getByTestId('people-list').getByTestId('participant')).toHaveCount(2)

    // Closing Bob's tab removes him from Alice's people list at once.
    await contextB.close()
    await expect(pageA.getByTestId('people-list').getByTestId('participant')).toHaveCount(1)
  } finally {
    await contextA.close().catch(() => undefined)
    await contextB.close().catch(() => undefined)
  }
})
