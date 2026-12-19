/**
 * The Owner removing a Participant: the target's tabs are disconnected with `removed` and 4413, its
 * browser cannot rejoin through any link until the Owner lets removed people back in, and the Owner's
 * own tabs can never be removed.
 */
import { describe, expect, it } from 'vitest'
import type { CreatedBoard } from '../../src/api'
import { TestClient, newBoard, serverUrl, waitFor } from './harness'

interface Watched {
  readonly client: TestClient
  closedWith: number | undefined
}

/** A connected client that has announced a Presence state, so the Owner can name it by client ID. */
async function join(secret: string, browserId?: string): Promise<Watched> {
  const client = new TestClient(secret, { browserId })
  const watched: Watched = { client, closedWith: undefined }
  client.provider.on('closed', ({ code }) => {
    watched.closedWith = code
  })
  await client.synced()
  client.provider.awareness.setLocalState({ name: 'someone' })
  return watched
}

/** Try to open the Board and report the close code, or 'joined' if the session started. */
async function attempt(secret: string, browserId?: string): Promise<number | 'joined'> {
  const client = new TestClient(secret, { browserId })
  try {
    return await new Promise<number | 'joined'>((resolve) => {
      client.provider.on('closed', ({ code }) => resolve(code))
      client.provider.on('session', () => resolve('joined'))
    })
  } finally {
    client.close()
  }
}

async function ownerCall(board: CreatedBoard, method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${serverUrl()}/api/owner${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${board.ownerSecret}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function remove(board: CreatedBoard, target: Watched, byBrowser = 'owner-browser'): Promise<Response> {
  return ownerCall(board, 'POST', `/participants/${target.client.provider.awareness.clientID}/remove`, { byBrowser })
}

/** Wait until the server has seen the client's Presence (it relays it to the others). */
async function announced(target: Watched, observer: Watched): Promise<void> {
  const id = target.client.provider.awareness.clientID
  await waitFor(() => observer.client.provider.awareness.getStates().has(id), 10_000, 'presence never arrived')
}

describe('Removing a Participant', () => {
  it('disconnects every tab of that browser with removed and 4413, and keeps the others', async () => {
    const board = await newBoard()
    const owner = await join(board.ownerSecret, 'owner-browser')
    const target = await join(board.editSecret, 'browser-x')
    const sameBrowserViewer = await join(board.viewSecret, 'browser-x')
    const bystander = await join(board.editSecret, 'browser-y')
    try {
      await announced(target, owner)
      const response = await remove(board, target)
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ keptOut: true })

      await waitFor(
        () => target.closedWith === 4413 && sameBrowserViewer.closedWith === 4413,
        10_000,
        'the removed browser was not closed with 4413',
      )
      expect(target.client.controls).toContainEqual({ type: 'disconnect', reason: 'removed' })
      expect(bystander.closedWith).toBeUndefined()
      expect(owner.closedWith).toBeUndefined()

      // Kept out through every link, while other browsers still join.
      expect(await attempt(board.editSecret, 'browser-x')).toBe(4413)
      expect(await attempt(board.viewSecret, 'browser-x')).toBe(4413)
      expect(await attempt(board.editSecret, 'browser-z')).toBe('joined')

      const settings = await (await ownerCall(board, 'GET', '/board')).json()
      expect(settings.removedCount).toBe(1)

      // Letting removed people back in.
      const cleared = await ownerCall(board, 'DELETE', '/removals')
      expect(await cleared.json()).toEqual({ cleared: 1 })
      expect(await attempt(board.editSecret, 'browser-x')).toBe('joined')
    } finally {
      for (const watched of [owner, target, sameBrowserViewer, bystander]) watched.client.close()
    }
  })

  it("refuses to remove the Owner's tabs: the Owner link, or a tab of the Owner's own browser", async () => {
    const board = await newBoard()
    const owner = await join(board.ownerSecret, 'owner-browser')
    const ownerEditTab = await join(board.editSecret, 'owner-browser')
    const observer = await join(board.viewSecret, 'browser-v')
    try {
      await announced(owner, observer)
      await announced(ownerEditTab, observer)
      expect((await remove(board, owner, 'other')).status).toBe(409)
      expect((await remove(board, ownerEditTab, 'owner-browser')).status).toBe(409)
      expect(owner.closedWith).toBeUndefined()
      expect(ownerEditTab.closedWith).toBeUndefined()
    } finally {
      for (const watched of [owner, ownerEditTab, observer]) watched.client.close()
    }
  })

  it('a client that sent no browser ID is disconnected but not kept out; an unknown client ID is 404', async () => {
    const board = await newBoard()
    const owner = await join(board.ownerSecret, 'owner-browser')
    const anonymous = await join(board.editSecret)
    try {
      await announced(anonymous, owner)
      const response = await remove(board, anonymous)
      expect(await response.json()).toEqual({ keptOut: false })
      await waitFor(() => anonymous.closedWith === 4413, 10_000, 'not disconnected')
      expect((await ownerCall(board, 'POST', '/participants/123456789/remove', {})).status).toBe(404)
    } finally {
      owner.client.close()
      anonymous.client.close()
    }
  })

  it('only the Owner secret can remove', async () => {
    const board = await newBoard()
    const response = await fetch(`${serverUrl()}/api/owner/participants/1/remove`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${board.editSecret}` },
    })
    expect(response.status).toBe(404)
  })
})
