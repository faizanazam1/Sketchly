/**
 * Compaction, batched saves and catch-up, seen through the server's public surface.
 *
 * The global server runs with COMPACTION_THRESHOLD=20 and FLUSH_INTERVAL_SECONDS=0.05
 * (see support.ts). Tests that need other settings start their own server on the same
 * database. Stored bytes are read straight from Postgres: that is a black-box observation
 * of what survives a restart, not a check of how the server stores it.
 */
import { describe, expect, inject, it } from 'vitest'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import pg from 'pg'
import * as Y from 'yjs'
import { webSocketUrl } from '../../src/api'
import { BoardModel } from '../../src/board/BoardModel'
import { WebsocketProvider } from '../../src/sync/WebsocketProvider'
import { currentServer, newBoard, serverUrl, TestClient, waitFor, withTimeout } from './harness'
import { delay, freePort, restartServer, startServer, stopServer } from './support'

const rect = { kind: 'rectangle' as const, x: 0, y: 0, width: 10, height: 10 }

const MESSAGE_SYNC = 0
const SYNC_STEP2 = 1

interface SyncStep2Reply {
  /** Size of the binary frame the server sent as its sync step 2. */
  readonly frameBytes: number
  /** The update the server sent: what the client was missing. */
  readonly update: Uint8Array
}

/**
 * A raw WebSocket client for the sync protocol. It authenticates, sends sync step 1 with
 * `stateVector`, and returns the server's sync step 2 reply. It bypasses the provider so
 * the bytes measured are exactly the bytes the server sent.
 */
function requestSyncStep2(baseUrl: string, secret: string, stateVector: Uint8Array): Promise<SyncStep2Reply> {
  const reply = new Promise<SyncStep2Reply>((resolve, reject) => {
    const socket = new WebSocket(webSocketUrl(baseUrl))
    socket.binaryType = 'arraybuffer'
    socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'auth', secret })))
    socket.addEventListener('error', () => reject(new Error('raw socket error')))
    socket.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (typeof event.data === 'string') {
        if (JSON.parse(event.data).type === 'session') {
          const encoder = encoding.createEncoder()
          encoding.writeVarUint(encoder, MESSAGE_SYNC)
          encoding.writeVarUint(encoder, 0) // sync step 1
          encoding.writeVarUint8Array(encoder, stateVector)
          socket.send(encoding.toUint8Array(encoder))
        }
        return
      }
      const frame = new Uint8Array(event.data as ArrayBuffer)
      const decoder = decoding.createDecoder(frame)
      if (decoding.readVarUint(decoder) !== MESSAGE_SYNC) return
      if (decoding.readVarUint(decoder) !== SYNC_STEP2) return
      const update = decoding.readVarUint8Array(decoder)
      socket.close()
      resolve({ frameBytes: frame.byteLength, update })
    })
  })
  return withTimeout(reply, 10_000, 'no sync step 2 from the server')
}

/** The Shapes a brand-new client would receive from the server. */
async function shapesOnServer(baseUrl: string, secret: string): Promise<BoardModel> {
  const full = await requestSyncStep2(baseUrl, secret, Y.encodeStateVector(new Y.Doc()))
  const copy = new BoardModel()
  Y.applyUpdate(copy.doc, full.update)
  return copy
}

interface StoredBytes {
  readonly logRows: number
  readonly logBytes: number
  readonly snapshotExists: boolean
  readonly snapshotBytes: number
}

/** What this Board occupies in Postgres: its snapshot plus its update log. */
async function storedBytes(boardId: string, databaseUrl: string): Promise<StoredBytes> {
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    const log = await client.query<{ rows: string; bytes: string }>(
      'SELECT count(*) AS rows, coalesce(sum(octet_length("update")), 0) AS bytes FROM update_log WHERE board_id = $1',
      [boardId],
    )
    const snapshot = await client.query<{ bytes: string }>(
      'SELECT octet_length(state) AS bytes FROM snapshots WHERE board_id = $1',
      [boardId],
    )
    return {
      logRows: Number(log.rows[0]?.rows ?? 0),
      logBytes: Number(log.rows[0]?.bytes ?? 0),
      snapshotExists: snapshot.rows.length > 0,
      snapshotBytes: Number(snapshot.rows[0]?.bytes ?? 0),
    }
  } finally {
    await client.end()
  }
}

async function waitForAsync(condition: () => Promise<boolean>, timeoutMs: number, message: string): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await condition()) return
    await delay(50)
  }
  throw new Error(message)
}

/** Resolves once the Board has a snapshot and an empty log: the final save has happened. */
async function waitForCompaction(boardId: string, databaseUrl: string): Promise<StoredBytes> {
  let latest: StoredBytes | undefined
  await waitForAsync(
    async () => {
      latest = await storedBytes(boardId, databaseUrl)
      return latest.snapshotExists && latest.logRows === 0
    },
    10_000,
    `Board was not compacted; last reading ${JSON.stringify(latest)}`,
  )
  if (latest === undefined) throw new Error('no reading')
  return latest
}

function sortedGeometry(model: BoardModel) {
  return model.getShapes().map((shape) => ({ id: shape.id, x: shape.x, y: shape.y, order: shape.order }))
}

async function createRawBoard(baseUrl: string): Promise<{ boardId: string; editSecret: string }> {
  const response = await fetch(`${baseUrl}/api/boards`, { method: 'POST' })
  return (await response.json()) as { boardId: string; editSecret: string }
}

describe('compaction and catch-up against the real server', () => {
  it('state after compaction and a restart equals the state before', async () => {
    const board = await newBoard()
    const alice = new TestClient(board.editSecret)
    await alice.synced()
    // 40 commits: well past the threshold of 20, so the flusher compacts during the session.
    for (let i = 0; i < 30; i++) alice.model.createShape({ ...rect, x: i * 12 })
    for (let i = 0; i < 10; i++) alice.model.undo()
    await waitFor(() => alice.model.getShapes().length === 20, 10_000, 'edits did not apply')
    const beforeShapes = sortedGeometry(alice.model)

    alice.close()
    await waitForCompaction(board.boardId, currentServer().databaseUrl)

    await restartServer(inject('stateFile'))

    const dave = new TestClient(board.editSecret)
    await dave.synced()
    await waitFor(() => dave.model.getShapes().length === 20, 10_000, 'Shapes were not reloaded')
    expect(sortedGeometry(dave.model)).toEqual(beforeShapes)

    // Two copies loaded after the restart agree byte for byte. (The live copy before the
    // restart is compared by Shapes only: its encoded state can differ from any copy that
    // was rebuilt from updates, even with no compaction, after undo-heavy editing.)
    const eve = new TestClient(board.editSecret)
    await eve.synced()
    await waitFor(() => eve.model.getShapes().length === 20, 10_000, 'Shapes were not reloaded')
    expect(eve.model.fingerprint()).toBe(dave.model.fingerprint())
    dave.close()
    eve.close()
  })

  it('stored bytes shrink after compaction for an edit-heavy Board', async () => {
    const databaseUrl = currentServer().databaseUrl
    const port = await freePort()
    // A high threshold keeps compaction out of the way until the last Participant leaves.
    const pid = await startServer(port, databaseUrl, { COMPACTION_THRESHOLD: '100000' })
    const baseUrl = `http://127.0.0.1:${port}`
    try {
      const board = await createRawBoard(baseUrl)
      const model = new BoardModel()
      const provider = new WebsocketProvider({
        url: webSocketUrl(baseUrl),
        secret: board.editSecret,
        doc: model.doc,
        WebSocketImpl: WebSocket,
        minBackoffMs: 50,
      })
      await withTimeout(provider.whenSynced(), 10_000, 'client did not sync')

      // Every commit is one update. Creating then undoing keeps the Board small but grows the log.
      const edits = 150
      for (let i = 0; i < edits; i++) {
        model.createShape({ ...rect, x: i })
        model.undo()
      }
      const expectedRows = edits * 2
      await waitForAsync(
        async () => (await storedBytes(board.boardId, databaseUrl)).logRows === expectedRows,
        10_000,
        'batched flush did not write every update',
      )
      const before = await storedBytes(board.boardId, databaseUrl)
      expect(before.snapshotExists).toBe(false)

      provider.destroy()
      const after = await waitForCompaction(board.boardId, databaseUrl)

      expect(after.snapshotBytes).toBeGreaterThan(0)
      expect(after.snapshotBytes).toBeLessThan(before.logBytes)
    } finally {
      await stopServer(pid, port)
    }
  })

  it('a reconnecting client receives only the updates it is missing', async () => {
    const board = await newBoard()
    const baseUrl = serverUrl()
    const alice = new TestClient(board.editSecret)
    await alice.synced()
    for (let i = 0; i < 40; i++) alice.model.createShape({ ...rect, x: i * 12 })
    await waitForAsync(
      async () => (await shapesOnServer(baseUrl, board.editSecret)).getShapes().length === 40,
      10_000,
      'server did not receive the Shapes',
    )

    const carol = new TestClient(board.editSecret)
    await carol.synced()
    await waitFor(() => carol.model.getShapes().length === 40, 10_000, 'carol did not get the Shapes')
    const stale = Y.encodeStateVector(carol.model.doc)
    carol.close()

    // While carol is away, one more Shape is made.
    alice.model.createShape({ ...rect, x: 999 })
    await waitForAsync(
      async () => (await shapesOnServer(baseUrl, board.editSecret)).getShapes().length === 41,
      10_000,
      'server did not receive the new Shape',
    )

    const reconnect = await requestSyncStep2(baseUrl, board.editSecret, stale)
    const fresh = await requestSyncStep2(baseUrl, board.editSecret, Y.encodeStateVector(new Y.Doc()))
    const upToDate = await requestSyncStep2(baseUrl, board.editSecret, Y.encodeStateVector(alice.model.doc))

    // A fresh client gets everything; the reconnecting one gets about one Shape's worth.
    expect(reconnect.frameBytes).toBeLessThan(fresh.frameBytes / 10)
    // A client that is already up to date gets an empty update back.
    expect(upToDate.update.byteLength).toBeLessThanOrEqual(2)

    // Applying the reply to carol's old copy brings it level with everyone else.
    Y.applyUpdate(carol.model.doc, reconnect.update)
    expect(carol.model.getShapes()).toHaveLength(41)
    expect(carol.model.fingerprint()).toBe(alice.model.fingerprint())

    alice.close()
  })

  it('updates sent just before a graceful server stop survive a restart', async () => {
    const databaseUrl = currentServer().databaseUrl
    const port = await freePort()
    // The flush interval is far longer than the test, so only shutdown can write the batch.
    const pid = await startServer(port, databaseUrl, { FLUSH_INTERVAL_SECONDS: '3600' })
    const baseUrl = `http://127.0.0.1:${port}`
    const board = await createRawBoard(baseUrl)

    const alice = new BoardModel()
    const bob = new BoardModel()
    const providers = [alice, bob].map(
      (model) =>
        new WebsocketProvider({
          url: webSocketUrl(baseUrl),
          secret: board.editSecret,
          doc: model.doc,
          WebSocketImpl: WebSocket,
          minBackoffMs: 50,
          maxBackoffMs: 200,
        }),
    )
    await withTimeout(Promise.all(providers.map((p) => p.whenSynced())), 10_000, 'no sync')

    alice.createShape(rect)
    alice.createShape({ ...rect, x: 40 })
    // Broadcast does not wait for the database, so bob sees the Shapes before they are saved.
    await waitFor(() => bob.getShapes().length === 2, 10_000, 'bob did not receive the Shapes')
    expect((await storedBytes(board.boardId, databaseUrl)).logRows).toBe(0)

    await stopServer(pid, port)
    providers.forEach((p) => p.destroy())

    const restartedPort = await freePort()
    const restartedPid = await startServer(restartedPort, databaseUrl)
    try {
      const restartedUrl = `http://127.0.0.1:${restartedPort}`
      const reloaded = await shapesOnServer(restartedUrl, board.editSecret)
      expect(reloaded.getShapes()).toHaveLength(2)
      expect(reloaded.fingerprint()).toBe(alice.fingerprint())
    } finally {
      await stopServer(restartedPid, restartedPort)
    }
  })
})
