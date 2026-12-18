/**
 * Server public surface, seen through real Node clients built on the Board model and
 * WebsocketProvider. Runs against the real backend and a throwaway Postgres database
 * (see globalSetup.ts).
 */
import { describe, expect, inject, it } from 'vitest'
import { webSocketUrl } from '../../src/api'
import { BoardModel } from '../../src/board/BoardModel'
import { WebsocketProvider } from '../../src/sync/WebsocketProvider'
import { newBoard, serverUrl, TestClient, waitFor, withTimeout } from './harness'
import { restartServer } from './support'

const rect = { kind: 'rectangle' as const, x: 0, y: 0, width: 10, height: 10 }

function sortedGeometry(model: BoardModel) {
  return model.getShapes().map((shape) => ({ id: shape.id, x: shape.x, y: shape.y, order: shape.order }))
}

describe('Board sync against the real server', () => {
  it('two clients creating rectangles concurrently converge', async () => {
    const board = await newBoard()
    const alice = new TestClient(board.editSecret)
    const bob = new TestClient(board.editSecret)
    await Promise.all([alice.synced(), bob.synced()])

    for (let i = 0; i < 3; i++) {
      alice.model.createShape({ ...rect, x: i * 20 })
      bob.model.createShape({ ...rect, x: 200 + i * 20 })
    }

    await waitFor(
      () => alice.model.getShapes().length === 6 && bob.model.getShapes().length === 6,
      10_000,
      'copies did not converge',
    )
    expect(sortedGeometry(alice.model)).toEqual(sortedGeometry(bob.model))
    expect(alice.model.fingerprint()).toBe(bob.model.fingerprint())

    alice.close()
    bob.close()
  })

  it('a fresh client gets the same encoded state and fingerprint as the other copies', async () => {
    const board = await newBoard()
    const alice = new TestClient(board.editSecret)
    await alice.synced()
    alice.model.createShape(rect)
    alice.model.createShape({ ...rect, x: 50 })

    const carol = new TestClient(board.editSecret)
    await carol.synced()
    await waitFor(() => carol.model.getShapes().length === 2, 10_000, 'fresh client did not sync')

    expect(carol.model.encodeState()).toEqual(alice.model.encodeState())
    expect(carol.model.fingerprint()).toBe(alice.model.fingerprint())

    alice.close()
    carol.close()
  })

  it('after every client leaves and the server restarts, a new client sees the same Shapes', async () => {
    const board = await newBoard()
    const alice = new TestClient(board.editSecret)
    await alice.synced()
    alice.model.createShape(rect)
    alice.model.createShape({ ...rect, x: 90 })
    await waitFor(() => alice.model.getShapes().length === 2)
    const before = alice.model.encodeState()
    alice.close()

    await restartServer(inject('stateFile'))

    const dave = new TestClient(board.editSecret)
    await dave.synced()
    await waitFor(() => dave.model.getShapes().length === 2, 10_000, 'Shapes were not reloaded')
    expect(dave.model.encodeState()).toEqual(before)
    dave.close()
  })

  it('a connection with an unknown secret is closed with 4404', async () => {
    const provider = new WebsocketProvider({
      url: webSocketUrl(serverUrl()),
      secret: 'A'.repeat(22),
      doc: new BoardModel().doc,
      WebSocketImpl: WebSocket,
      minBackoffMs: 50,
    })
    const closed = await withTimeout(
      new Promise<{ code: number }>((resolve) => provider.on('closed', resolve)),
      10_000,
      'no close event',
    )
    expect(closed.code).toBe(4404)
    provider.destroy()
  })

  it('sends the secret as the first message and never in the URL', async () => {
    const board = await newBoard()
    const urls: string[] = []
    const sent: unknown[] = []
    class RecordingWebSocket extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols)
        urls.push(String(url))
      }

      override send(data: string | ArrayBufferLike | Blob | ArrayBufferView<ArrayBufferLike>): void {
        sent.push(data)
        super.send(data)
      }
    }

    const client = new TestClient(board.editSecret, { WebSocketImpl: RecordingWebSocket })
    await client.synced()

    expect(urls.join(' ')).not.toContain(board.editSecret)
    expect(typeof sent[0]).toBe('string')
    expect(JSON.parse(sent[0] as string)).toEqual({ type: 'auth', secret: board.editSecret })
    client.close()
  })

  it('refuses updates from a Viewer, and they never reach an Editor', async () => {
    const board = await newBoard()
    const editor = new TestClient(board.editSecret)
    const viewer = new TestClient(board.viewSecret)
    await Promise.all([editor.synced(), viewer.synced()])

    viewer.model.createShape(rect)

    await waitFor(
      () => viewer.controls.some((message) => message.type === 'refused'),
      10_000,
      'viewer update was not refused',
    )
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(editor.model.getShapes()).toHaveLength(0)
    editor.close()
    viewer.close()
  })

  it('the Owner link connects as an editor with owner set', async () => {
    const board = await newBoard()
    const owner = new TestClient(board.ownerSecret)
    await owner.synced()
    expect(owner.provider.sessionInfo).toMatchObject({
      boardId: board.boardId,
      role: 'editor',
      owner: true,
      locked: false,
    })
    owner.close()
  })
})
