/**
 * Owner actions on the links and on the Board, through the server's public surface, on a dedicated
 * server with a short expiry check (EXPIRY_CHECK_SECONDS). The API only offers 1, 7 and 30 days, so
 * the test moves the clock by writing an `*_expires_at` in the past straight into Postgres.
 */
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createBoard, type CreatedBoard } from '../../src/api'
import { TestClient, waitFor } from './harness'
import {
  ADMIN_DATABASE_URL,
  createDatabase,
  delay,
  dropDatabase,
  freePort,
  migrate,
  newDatabaseName,
  serverBaseUrl,
  startServer,
  stopServer,
  withDatabase,
  type ServerState,
} from './support'

interface DedicatedServer {
  readonly baseUrl: string
  readonly databaseUrl: string
  readonly databaseName: string
  readonly port: number
  readonly pid: number
}

let server: DedicatedServer

beforeAll(async () => {
  const databaseName = newDatabaseName()
  const databaseUrl = withDatabase(ADMIN_DATABASE_URL, databaseName)
  createDatabase(databaseName)
  migrate(databaseUrl)
  const port = await freePort()
  const pid = await startServer(port, databaseUrl, {
    EXPIRY_CHECK_SECONDS: '0.2',
    FLUSH_INTERVAL_SECONDS: '0.05',
  })
  const state: ServerState = { port, pid, databaseUrl, databaseName }
  server = { baseUrl: serverBaseUrl(state), databaseUrl, databaseName, port, pid }
})

afterAll(async () => {
  if (!server) return
  await stopServer(server.pid, server.port)
  dropDatabase(server.databaseName)
})

/** A client plus what the server closed it with, if it was closed. */
interface Watched {
  readonly client: TestClient
  closedWith: number | undefined
}

function connect(secret: string): Watched {
  const client = new TestClient(secret, { baseUrl: server.baseUrl })
  const watched: Watched = { client, closedWith: undefined }
  client.provider.on('closed', ({ code }) => {
    watched.closedWith = code
  })
  return watched
}

function hasDisconnect(watched: Watched, reason: string): boolean {
  return watched.client.controls.some((message) => message.type === 'disconnect' && message.reason === reason)
}

/** Call an Owner endpoint with the Owner secret in the Authorization header. */
async function owner(
  board: CreatedBoard,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  return fetch(`${server.baseUrl}/api/owner${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${board.ownerSecret}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function sql<T extends pg.QueryResultRow>(text: string, values: unknown[]): Promise<T[]> {
  const client = new pg.Client({ connectionString: server.databaseUrl })
  await client.connect()
  try {
    return (await client.query<T>(text, values)).rows
  } finally {
    await client.end()
  }
}

async function countRows(table: string, boardId: string): Promise<number> {
  const key = table === 'boards' ? 'id' : 'board_id'
  const rows = await sql<{ n: string }>(`SELECT count(*)::text AS n FROM ${table} WHERE ${key} = $1`, [boardId])
  return Number(rows[0]?.n ?? 0)
}

/** Wait until an async condition holds (the server writes its log about once a flush interval). */
async function until(condition: () => Promise<boolean>, message: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await condition()) return
    await delay(50)
  }
  throw new Error(message)
}

describe('Replacing a link', () => {
  it('refuses the old secret, disconnects only the sessions that used it with link_replaced and 4410', async () => {
    const board = await createBoard(server.baseUrl)
    const editA = connect(board.editSecret)
    const editB = connect(board.editSecret)
    const viewer = connect(board.viewSecret)
    const ownerTab = connect(board.ownerSecret)
    try {
      await Promise.all([editA, editB, viewer, ownerTab].map((watched) => watched.client.synced()))

      const response = await owner(board, 'POST', '/links/edit/replace')
      expect(response.status).toBe(200)
      const { secret: newEdit } = (await response.json()) as { secret: string }
      expect(newEdit).not.toBe(board.editSecret)

      await waitFor(() => editA.closedWith === 4410 && editB.closedWith === 4410, 10_000, 'edit sessions were not closed 4410')
      expect(hasDisconnect(editA, 'link_replaced')).toBe(true)
      expect(hasDisconnect(editB, 'link_replaced')).toBe(true)

      // The View and Owner sessions stay, and they still see each other's changes.
      expect(viewer.closedWith).toBeUndefined()
      expect(ownerTab.closedWith).toBeUndefined()
      ownerTab.client.model.createShape({ kind: 'rectangle', x: 1, y: 1, width: 10, height: 10 })
      await waitFor(() => viewer.client.model.getShapes().length === 1, 10_000, 'view session lost the Board')

      // The old secret is refused; the new one connects.
      const stale = connect(board.editSecret)
      await waitFor(() => stale.closedWith === 4404, 10_000, 'old secret was not refused')
      const fresh = connect(newEdit)
      try {
        await fresh.client.synced()
        expect(fresh.closedWith).toBeUndefined()
      } finally {
        fresh.client.close()
      }
    } finally {
      for (const watched of [editA, editB, viewer, ownerTab]) watched.client.close()
    }
  })

  it('replacing the View link disconnects View sessions and leaves Edit sessions alone', async () => {
    const board = await createBoard(server.baseUrl)
    const viewer = connect(board.viewSecret)
    const editor = connect(board.editSecret)
    try {
      await Promise.all([viewer.client.synced(), editor.client.synced()])
      expect((await owner(board, 'POST', '/links/view/replace')).status).toBe(200)
      await waitFor(() => viewer.closedWith === 4410, 10_000, 'view session was not closed 4410')
      expect(hasDisconnect(viewer, 'link_replaced')).toBe(true)
      expect(editor.closedWith).toBeUndefined()
    } finally {
      viewer.client.close()
      editor.client.close()
    }
  })
})

describe('Link expiry', () => {
  it('disconnects sessions whose link has expired (link_expired, 4411), keeps the Owner, and refuses new ones', async () => {
    const board = await createBoard(server.baseUrl)
    const editor = connect(board.editSecret)
    const viewer = connect(board.viewSecret)
    const ownerTab = connect(board.ownerSecret)
    try {
      await Promise.all([editor, viewer, ownerTab].map((watched) => watched.client.synced()))

      const set = await owner(board, 'PUT', '/links/edit/expiry', { days: 7 })
      expect(set.status).toBe(200)
      const { expiresAt } = (await set.json()) as { expiresAt: string }
      expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now())

      // Move the clock: the edit link expired a second ago.
      await sql(`UPDATE boards SET edit_expires_at = now() - interval '1 second' WHERE id = $1`, [board.boardId])

      await waitFor(() => editor.closedWith === 4411, 10_000, 'expired edit session was not closed 4411')
      expect(hasDisconnect(editor, 'link_expired')).toBe(true)
      expect(viewer.closedWith).toBeUndefined()
      expect(ownerTab.closedWith).toBeUndefined()

      const refused = connect(board.editSecret)
      await waitFor(() => refused.closedWith === 4411, 10_000, 'expired link was not refused on connect')
      expect(refused.client.provider.sessionInfo).toBeNull()
    } finally {
      for (const watched of [editor, viewer, ownerTab]) watched.client.close()
    }
  })

  it('an expired View link is refused on connect with 4411 and never expires for the Owner', async () => {
    const board = await createBoard(server.baseUrl)
    await sql(`UPDATE boards SET view_expires_at = now() - interval '1 second' WHERE id = $1`, [board.boardId])
    const viewer = connect(board.viewSecret)
    await waitFor(() => viewer.closedWith === 4411, 10_000, 'expired view link was not refused')

    const ownerTab = connect(board.ownerSecret)
    try {
      await ownerTab.client.synced()
      expect(ownerTab.closedWith).toBeUndefined()
    } finally {
      ownerTab.client.close()
    }
  })

  it('setting expiry back to never makes the link work again', async () => {
    const board = await createBoard(server.baseUrl)
    await sql(`UPDATE boards SET edit_expires_at = now() - interval '1 second' WHERE id = $1`, [board.boardId])
    const expired = connect(board.editSecret)
    await waitFor(() => expired.closedWith === 4411, 10_000, 'expired edit link was not refused')

    expect((await owner(board, 'PUT', '/links/edit/expiry', { days: null })).status).toBe(200)
    const rows = await sql<{ edit_expires_at: string | null }>(
      'SELECT edit_expires_at FROM boards WHERE id = $1',
      [board.boardId],
    )
    expect(rows[0]?.edit_expires_at).toBeNull()
    const again = connect(board.editSecret)
    try {
      await again.client.synced()
      expect(again.closedWith).toBeUndefined()
    } finally {
      again.client.close()
    }
  })
})

describe('Deleting a Board', () => {
  it('removes the Board, its snapshot and log, and disconnects every session with deleted and 4412', async () => {
    const board = await createBoard(server.baseUrl)
    const editor = connect(board.editSecret)
    const viewer = connect(board.viewSecret)
    const ownerTab = connect(board.ownerSecret)
    try {
      await Promise.all([editor, viewer, ownerTab].map((watched) => watched.client.synced()))
      editor.client.model.createShape({ kind: 'rectangle', x: 0, y: 0, width: 20, height: 20 })
      await until(
        async () => (await countRows('update_log', board.boardId)) >= 1,
        'the update was never written to the log',
      )

      // Updates sent right before the delete must not be stored afterwards.
      editor.client.model.createShape({ kind: 'rectangle', x: 5, y: 5, width: 20, height: 20 })
      const response = await owner(board, 'DELETE', '/board')
      expect(response.status).toBe(204)

      await waitFor(
        () => [editor, viewer, ownerTab].every((watched) => watched.closedWith === 4412),
        10_000,
        'sessions were not closed 4412',
      )
      for (const watched of [editor, viewer, ownerTab]) {
        expect(hasDisconnect(watched, 'deleted')).toBe(true)
      }

      // Longer than the flush interval (0.05 s on this server): nothing may come back.
      await delay(500)
      expect(await countRows('boards', board.boardId)).toBe(0)
      expect(await countRows('snapshots', board.boardId)).toBe(0)
      expect(await countRows('update_log', board.boardId)).toBe(0)

      const late = connect(board.editSecret)
      await waitFor(() => late.closedWith === 4404, 10_000, 'deleted Board was not refused')
      expect(late.client.provider.sessionInfo).toBeNull()
    } finally {
      for (const watched of [editor, viewer, ownerTab]) watched.client.close()
    }
  })

  it('a Board with no sessions is deleted from the database too', async () => {
    const board = await createBoard(server.baseUrl)
    const response = await owner(board, 'DELETE', '/board')
    expect(response.status).toBe(204)
    expect(await countRows('boards', board.boardId)).toBe(0)
  })
})
