/**
 * Size and participant limits through the server's public surface, on a dedicated server started
 * with small limits (MAX_BOARD_BYTES, MAX_PARTICIPANTS). The server is restarted with different
 * limits to show that a Board over its limit reports it on connect and that refused updates are
 * not stored.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createBoard } from '../../src/api'
import { delay, freePort, migrate, createDatabase, dropDatabase, newDatabaseName, startServer, stopServer, withDatabase, ADMIN_DATABASE_URL } from './support'
import { TestClient, waitFor } from './harness'

const FIRST_LIMIT_BYTES = 40_000
const SMALL_LIMIT_BYTES = 20_000
const MAX_PARTICIPANTS = 3

interface DedicatedServer {
  readonly baseUrl: string
  readonly databaseUrl: string
  readonly databaseName: string
  readonly port: number
  pid: number
}

let server: DedicatedServer

function limitEnv(maxBoardBytes: number): Record<string, string> {
  return { MAX_BOARD_BYTES: String(maxBoardBytes), MAX_PARTICIPANTS: String(MAX_PARTICIPANTS) }
}

/** Stop the dedicated server (flushing its Boards) and start it again with new limits. */
async function restartWith(maxBoardBytes: number): Promise<void> {
  await stopServer(server.pid, server.port)
  server.pid = await startServer(server.port, server.databaseUrl, limitEnv(maxBoardBytes))
}

beforeAll(async () => {
  const databaseName = newDatabaseName()
  const databaseUrl = withDatabase(ADMIN_DATABASE_URL, databaseName)
  createDatabase(databaseName)
  migrate(databaseUrl)
  const port = await freePort()
  const pid = await startServer(port, databaseUrl, limitEnv(FIRST_LIMIT_BYTES))
  server = { baseUrl: `http://127.0.0.1:${port}`, databaseUrl, databaseName, port, pid }
})

afterAll(async () => {
  if (!server) return
  await stopServer(server.pid, server.port)
  dropDatabase(server.databaseName)
})

/** The text of a text Shape, or undefined when the Shape is missing or not a text Shape. */
function textOf(model: TestClient['model'], id: string): string | undefined {
  const shape = model.getShape(id)
  return shape?.kind === 'text' ? shape.text : undefined
}

/** Text Shape with `length` characters of content, written by `client` as one Commit. */
function addText(client: TestClient, length: number): string {
  const id = client.model.createShape({ kind: 'text', x: 0, y: 0, width: 200, height: 100 })
  client.model.insertText(id, 0, 'x'.repeat(length))
  return id
}

describe('Board size limit on the server', () => {
  it('applies an update that stays within the limit, and refuses one that would pass it', async () => {
    const board = await createBoard(server.baseUrl)
    const editor = new TestClient(board.editSecret, { baseUrl: server.baseUrl })
    const other = new TestClient(board.editSecret, { baseUrl: server.baseUrl })
    try {
      await Promise.all([editor.synced(), other.synced()])
      const id = editor.model.createShape({ kind: 'text', x: 0, y: 0, width: 200, height: 100 })
      editor.model.insertText(id, 0, 'a'.repeat(30_000))
      await waitFor(() => textOf(other.model, id)?.length === 30_000, 10_000, 'first text not applied')
      expect(editor.provider.sessionInfo?.overLimit).toBe(false)

      // 15,000 more characters take the Board past 40,000 bytes: refused, reported, not applied.
      editor.model.insertText(id, 30_000, 'b'.repeat(15_000))
      await waitFor(
        () => editor.controls.some((message) => message.type === 'refused' && message.reason === 'too_large'),
        10_000,
        'oversized update was not refused as too_large',
      )
      await delay(300)
      expect(textOf(other.model, id)?.length).toBe(30_000)
      expect(other.controls.some((message) => message.type === 'refused')).toBe(false)
    } finally {
      editor.close()
      other.close()
    }
  })

  it('reports overLimit for a Board over its limit, refuses Editors, and keeps refused content out of storage', async () => {
    // Created under the larger limit above; restarting with a smaller one leaves it over the limit.
    const board = await createBoard(server.baseUrl)
    const writer = new TestClient(board.editSecret, { baseUrl: server.baseUrl })
    await writer.synced()
    const id = addText(writer, 30_000)
    await waitFor(() => textOf(writer.model, id)?.length === 30_000, 10_000, 'text not written')
    writer.close()
    await delay(300)

    await restartWith(SMALL_LIMIT_BYTES)
    const editor = new TestClient(board.editSecret, { baseUrl: server.baseUrl })
    const viewer = new TestClient(board.viewSecret, { baseUrl: server.baseUrl })
    try {
      await Promise.all([editor.synced(), viewer.synced()])
      expect(editor.provider.sessionInfo?.overLimit).toBe(true)
      expect(viewer.provider.sessionInfo?.overLimit).toBe(true)

      editor.model.insertText(id, 30_000, 'refused')
      await waitFor(
        () => editor.controls.some((message) => message.type === 'refused' && message.reason === 'too_large'),
        10_000,
        'update to a full Board was not refused',
      )
      await delay(300)
      expect(textOf(viewer.model, id)?.length).toBe(30_000)
    } finally {
      editor.close()
      viewer.close()
    }

    // After a restart the refused text is still not there.
    const reloaded = new TestClient(board.viewSecret, { baseUrl: server.baseUrl })
    try {
      await reloaded.synced()
      expect(textOf(reloaded.model, id)?.length).toBe(30_000)
      expect(textOf(reloaded.model, id)?.endsWith('refused')).toBe(false)
    } finally {
      reloaded.close()
    }
  })
})

describe('Participant limit on the server', () => {
  it('closes the connection beyond the limit with 4409 before any session message', async () => {
    await restartWith(FIRST_LIMIT_BYTES)
    const board = await createBoard(server.baseUrl)
    const connected = [
      new TestClient(board.editSecret, { baseUrl: server.baseUrl }),
      new TestClient(board.viewSecret, { baseUrl: server.baseUrl }),
      new TestClient(board.ownerSecret, { baseUrl: server.baseUrl }),
    ]
    let extra: TestClient | null = null
    const closedWith: number[] = []
    try {
      // The extra connection starts only once the three have their places, so it is always the one refused.
      await Promise.all(connected.map((client) => client.synced()))
      extra = new TestClient(board.editSecret, { baseUrl: server.baseUrl })
      extra.provider.on('closed', ({ code }) => closedWith.push(code))
      await waitFor(() => closedWith.length === 1, 10_000, 'the extra connection was not closed')
      expect(closedWith).toEqual([4409])
      expect(extra.provider.sessionInfo).toBeNull()

      // Leaving frees a place for the next connection.
      connected[2]?.close()
      await delay(300)
      const replacement = new TestClient(board.editSecret, { baseUrl: server.baseUrl })
      try {
        await replacement.synced()
        expect(replacement.provider.sessionInfo?.role).toBe('editor')
      } finally {
        replacement.close()
      }
    } finally {
      for (const client of connected) client.close()
      extra?.close()
    }
  })
})
