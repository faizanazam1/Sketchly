/**
 * Presence (awareness) through the real server: relay, replay to late joiners, and removal when a
 * connection closes without leaving. Some clients here are raw sockets so the test controls the
 * close itself, rather than the client's own destroy.
 */
import { afterEach, describe, expect, it } from 'vitest'
import * as encoding from 'lib0/encoding'
import * as Y from 'yjs'
import { Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness'
import { webSocketUrl } from '../../src/api'
import { newBoard, serverUrl, TestClient, waitFor } from './harness'

const MESSAGE_AWARENESS = 1

interface RawConnection {
  readonly socket: WebSocket
  readonly close: () => void
}

/** Open a socket, authenticate with `secret`, and resolve once the session message has arrived. */
function openRaw(secret: string): Promise<RawConnection> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(webSocketUrl(serverUrl()))
    socket.binaryType = 'arraybuffer'
    socket.onerror = () => reject(new Error('raw socket failed'))
    socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', secret }))
    socket.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string' && JSON.parse(event.data).type === 'session') {
        resolve({ socket, close: () => socket.close() })
      }
    }
  })
}

/** An awareness frame announcing one client with `state`. Returns the frame and that client's ID. */
function announceFrame(state: Record<string, unknown>): { frame: Uint8Array; clientId: number } {
  const doc = new Y.Doc()
  const awareness = new Awareness(doc)
  awareness.setLocalState(state)
  const update = encodeAwarenessUpdate(awareness, [awareness.clientID])
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, MESSAGE_AWARENESS)
  encoding.writeVarUint8Array(encoder, update)
  const result = { frame: encoding.toUint8Array(encoder), clientId: awareness.clientID }
  awareness.destroy()
  doc.destroy()
  return result
}

const presenceOf = { name: 'Ghost', colour: '#7b4fb3', role: 'editor', cursor: { x: 10, y: 20 }, selection: [] }

describe('Presence through the server', () => {
  const clients: TestClient[] = []
  const raw: RawConnection[] = []

  afterEach(() => {
    for (const client of clients.splice(0)) client.close()
    for (const connection of raw.splice(0)) connection.close()
  })

  function track(client: TestClient): TestClient {
    clients.push(client)
    return client
  }

  it('relays a Participant state to the others, and replays it to a late joiner', async () => {
    const board = await newBoard()
    const alice = track(new TestClient(board.editSecret))
    const bob = track(new TestClient(board.editSecret))
    await Promise.all([alice.synced(), bob.synced()])

    alice.provider.awareness.setLocalState({ ...presenceOf, name: 'Alice', cursor: { x: 1, y: 2 } })
    const aliceId = alice.provider.awareness.clientID
    await waitFor(() => bob.provider.awareness.getStates().get(aliceId)?.name === 'Alice', 10_000, 'bob did not see alice')

    const carol = track(new TestClient(board.editSecret))
    await carol.synced()
    await waitFor(
      () => carol.provider.awareness.getStates().get(aliceId)?.name === 'Alice',
      10_000,
      'late joiner was not sent the current presence',
    )
    expect(carol.provider.awareness.getStates().get(aliceId)).toMatchObject({ cursor: { x: 1, y: 2 } })
  })

  it('marks a connection removed when its socket closes without leaving', async () => {
    const board = await newBoard()
    const observer = track(new TestClient(board.editSecret))
    await observer.synced()

    const ghost = await openRaw(board.editSecret)
    raw.push(ghost)
    const announced = announceFrame(presenceOf)
    ghost.socket.send(announced.frame)
    await waitFor(() => observer.provider.awareness.getStates().has(announced.clientId), 10_000, 'ghost not seen')

    ghost.close()
    await waitFor(
      () => !observer.provider.awareness.getStates().has(announced.clientId),
      10_000,
      'ghost cursor was not removed after its socket closed',
    )
  })

  it('does not replay a removed connection to later joiners', async () => {
    const board = await newBoard()
    const ghost = await openRaw(board.editSecret)
    raw.push(ghost)
    const announced = announceFrame(presenceOf)
    ghost.socket.send(announced.frame)
    const observer = track(new TestClient(board.editSecret))
    await observer.synced()
    await waitFor(() => observer.provider.awareness.getStates().has(announced.clientId), 10_000, 'ghost not replayed')

    ghost.close()
    await waitFor(() => !observer.provider.awareness.getStates().has(announced.clientId), 10_000, 'ghost not removed')

    const latecomer = track(new TestClient(board.editSecret))
    await latecomer.synced()
    expect(latecomer.provider.awareness.getStates().has(announced.clientId)).toBe(false)
  })

  it('ignores a malformed awareness frame and keeps the connection working', async () => {
    const board = await newBoard()
    const observer = track(new TestClient(board.editSecret))
    await observer.synced()
    const sender = await openRaw(board.editSecret)
    raw.push(sender)

    // Type 1, then a length of 200 with no bytes after it.
    sender.socket.send(new Uint8Array([MESSAGE_AWARENESS, 200]))
    const valid = announceFrame(presenceOf)
    sender.socket.send(valid.frame)

    await waitFor(() => observer.provider.awareness.getStates().has(valid.clientId), 10_000, 'valid frame lost')
    expect(observer.provider.awareness.getStates().get(valid.clientId)).toMatchObject({ name: 'Ghost' })
  })
})
