import { expect, test, type Page, type WebSocketRoute } from './fixtures'
import { createBoard } from './support'

const OVER_LIMIT_TEXT = 'This Board is full (40 MB limit) and is now read-only'

async function openConnected(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await expect(page.getByTestId('connection-status')).toHaveAttribute('data-status', 'connected')
}

test('the 11th Participant of a Board sees "This Board is full"', async ({ browser }) => {
  test.setTimeout(180_000)
  const contexts = []
  try {
    const creator = await browser.newContext()
    contexts.push(creator)
    const creatorPage = await creator.newPage()
    const editUrl = await createBoard(creatorPage)

    // The creator is the first Participant; nine more fill the Board to its limit of ten.
    for (let i = 0; i < 9; i += 1) {
      const context = await browser.newContext()
      contexts.push(context)
      await openConnected(await context.newPage(), editUrl)
    }

    const eleventh = await browser.newContext()
    contexts.push(eleventh)
    const eleventhPage = await eleventh.newPage()
    await eleventhPage.goto(editUrl)
    await expect(eleventhPage.getByTestId('board-full')).toHaveText('This Board is full')
    await expect(eleventhPage.getByTestId('board-canvas')).toHaveCount(0)
  } finally {
    for (const context of contexts) await context.close()
  }
})

test('a Board at its size limit shows the read-only reason and disables the tools', async ({ browser }) => {
  const creator = await browser.newContext()
  const creatorPage = await creator.newPage()
  const participant = await browser.newContext()
  const page = await participant.newPage()
  const routes: WebSocketRoute[] = []
  try {
    const editUrl = await createBoard(creatorPage)
    await page.routeWebSocket(/\/api\/ws/, (ws) => {
      routes.push(ws)
      ws.connectToServer()
    })
    await openConnected(page, editUrl)
    await expect(page.getByTestId('read-only-reason')).toHaveCount(0)
    await expect(page.getByTestId('tool-rectangle')).toBeEnabled()

    // The server reports that the Board reached its limit: every Participant is told.
    routes[0]?.send(JSON.stringify({ type: 'overLimit', overLimit: true }))
    await expect(page.getByTestId('read-only-reason')).toHaveText(OVER_LIMIT_TEXT)
    await expect(page.getByTestId('tool-rectangle')).toBeDisabled()
    await expect(page.getByTestId('tool-select')).toBeEnabled()

    // A refused update is reported to its sender.
    routes[0]?.send(JSON.stringify({ type: 'refused', reason: 'too_large' }))
    await expect(page.getByTestId('refused-notice')).toHaveText(/over its size limit/)
  } finally {
    await creator.close()
    await participant.close()
  }
})
