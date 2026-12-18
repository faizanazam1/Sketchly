import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as encoding from 'lib0/encoding'
import * as syncProtocol from 'y-protocols/sync'
import * as Y from 'yjs'
import { WebsocketProvider, type ProviderStatus } from './WebsocketProvider'

/** A WebSocket double: the test decides what the "server" sends and when. */
class FakeSocket {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  static instances: FakeSocket[] = []

  readyState = FakeSocket.CONNECTING
  binaryType: BinaryType = 'blob'
  readonly sent: Array<string | Uint8Array> = []
  onopen: (() => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  readonly url: string

  constructor(url: string | URL) {
    this.url = String(url)
    FakeSocket.instances.push(this)
  }

  send(data: string | Uint8Array): void {
    this.sent.push(data)
  }

  close(code = 1000, reason = ''): void {
    if (this.readyState === FakeSocket.CLOSED) return
    this.readyState = FakeSocket.CLOSED
    this.onclose?.({ code, reason } as CloseEvent)
  }

  open(): void {
    this.readyState = FakeSocket.OPEN
    this.onopen?.()
  }

  receiveText(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent)
  }

  receiveBinary(bytes: Uint8Array): void {
    this.onmessage?.({ data: bytes.buffer.slice(0) } as MessageEvent)
  }
}

const sessionMessage = { type: 'session', boardId: 'b1', role: 'editor', owner: false, locked: false, overLimit: false }

function textFrames(socket: FakeSocket): unknown[] {
  return socket.sent.filter((frame): frame is string => typeof frame === 'string').map((frame) => JSON.parse(frame))
}

function connectAndSession(): FakeSocket {
  const socket = FakeSocket.instances[FakeSocket.instances.length - 1]
  if (!socket) throw new Error('no socket')
  socket.open()
  socket.receiveText(sessionMessage)
  return socket
}

describe('WebsocketProvider heartbeat', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeSocket.instances = []
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function create(): WebsocketProvider {
    return new WebsocketProvider({
      url: 'ws://test/api/ws',
      secret: 'secret',
      doc: new Y.Doc(),
      WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
      heartbeatIntervalMs: 20_000,
      heartbeatTimeoutMs: 10_000,
      minBackoffMs: 500,
      maxBackoffMs: 500,
    })
  }

  it('sends a ping every interval once the session is established', () => {
    const provider = create()
    const socket = connectAndSession()
    expect(textFrames(socket)).toEqual([{ type: 'auth', secret: 'secret' }])

    vi.advanceTimersByTime(19_999)
    expect(textFrames(socket).filter((m) => (m as { type: string }).type === 'ping')).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(textFrames(socket).filter((m) => (m as { type: string }).type === 'ping')).toHaveLength(1)
    provider.destroy()
  })

  it('does not ping before the session message', () => {
    const provider = create()
    const socket = FakeSocket.instances[0]
    socket?.open()
    vi.advanceTimersByTime(60_000)
    expect(textFrames(socket as FakeSocket).some((m) => (m as { type: string }).type === 'ping')).toBe(false)
    provider.destroy()
  })

  it('keeps the connection when the server answers the ping', () => {
    const provider = create()
    const socket = connectAndSession()
    vi.advanceTimersByTime(20_000)
    socket.receiveText({ type: 'pong' })
    vi.advanceTimersByTime(10_000)
    expect(FakeSocket.instances).toHaveLength(1)
    expect(provider.status).toBe('connected')
    provider.destroy()
  })

  it('treats the socket as dead when nothing arrives within the timeout and reconnects', () => {
    const provider = create()
    const statuses: ProviderStatus[] = []
    provider.on('status', (status) => statuses.push(status))
    const dead = connectAndSession()

    vi.advanceTimersByTime(20_000 + 10_000)
    expect(provider.status).toBe('offline')
    expect(dead.readyState).toBe(FakeSocket.CLOSED)

    vi.advanceTimersByTime(500)
    expect(FakeSocket.instances).toHaveLength(2)
    expect(provider.status).toBe('connecting')
    expect(statuses).toContain('offline')
    provider.destroy()
  })

  it('counts any message, not only a pong, as proof of life', () => {
    const provider = create()
    const socket = connectAndSession()
    vi.advanceTimersByTime(20_000)
    socket.receiveText({ type: 'lock', locked: false })
    vi.advanceTimersByTime(10_000)
    expect(FakeSocket.instances).toHaveLength(1)
    provider.destroy()
  })

  it('stops pinging after destroy', () => {
    const provider = create()
    const socket = connectAndSession()
    provider.destroy()
    vi.advanceTimersByTime(60_000)
    expect(textFrames(socket).some((m) => (m as { type: string }).type === 'ping')).toBe(false)
    expect(FakeSocket.instances).toHaveLength(1)
  })
})

/** A sync update frame from another Participant, as the server relays it. */
function remoteUpdateFrame(update: Uint8Array): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, 0)
  syncProtocol.writeUpdate(encoder, update)
  return encoding.toUint8Array(encoder)
}

function binaryFrames(socket: FakeSocket): Array<string | Uint8Array> {
  return socket.sent.filter((frame) => typeof frame !== 'string')
}

describe('WebsocketProvider refusals', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeSocket.instances = []
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function create(doc = new Y.Doc()): { provider: WebsocketProvider; doc: Y.Doc } {
    const provider = new WebsocketProvider({
      url: 'ws://test/api/ws',
      secret: 'secret',
      doc,
      WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
      heartbeatIntervalMs: 20_000,
      heartbeatTimeoutMs: 10_000,
      minBackoffMs: 500,
      maxBackoffMs: 500,
    })
    return { provider, doc }
  }

  it('sends local changes while not refused', () => {
    const { provider, doc } = create()
    const socket = connectAndSession()
    const before = binaryFrames(socket).length
    doc.getMap('shapes').set('a', 1)
    expect(binaryFrames(socket).length).toBeGreaterThan(before)
    expect(provider.frozen).toBe(false)
    provider.destroy()
  })

  it('freezes on the first refusal: local changes are no longer sent, and the refusal is still reported', () => {
    const { provider, doc } = create()
    const socket = connectAndSession()
    const reasons: string[] = []
    provider.on('control', (message) => {
      if (message.type === 'refused') reasons.push(message.reason)
    })

    socket.receiveText({ type: 'refused', reason: 'locked' })
    expect(provider.frozen).toBe(true)
    expect(reasons).toEqual(['locked'])

    const before = binaryFrames(socket).length
    doc.getMap('shapes').set('offline', 1)
    expect(binaryFrames(socket)).toHaveLength(before)
    provider.destroy()
  })

  it('a frozen copy does not apply the Board\'s sync messages', () => {
    const { provider, doc } = create()
    const socket = connectAndSession()
    socket.receiveText({ type: 'refused', reason: 'viewer' })

    const remote = new Y.Doc()
    remote.getMap('shapes').set('fromBoard', 1)
    socket.receiveBinary(remoteUpdateFrame(Y.encodeStateAsUpdate(remote)))
    expect(doc.getMap('shapes').has('fromBoard')).toBe(false)
    provider.destroy()
  })

  it('a frozen copy does not reconnect after the socket drops', () => {
    const { provider } = create()
    const socket = connectAndSession()
    socket.receiveText({ type: 'refused', reason: 'too_large' })
    socket.close(1006, 'dropped')

    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.instances).toHaveLength(1)
    expect(provider.status).toBe('offline')
    provider.destroy()
  })

  it('still delivers control messages after a freeze, so the Owner\'s lock state stays current', () => {
    const { provider } = create()
    const socket = connectAndSession()
    socket.receiveText({ type: 'refused', reason: 'locked' })
    const seen: string[] = []
    provider.on('control', (message) => seen.push(message.type))
    socket.receiveText({ type: 'lock', locked: false })
    expect(seen).toEqual(['lock'])
    provider.destroy()
  })

  it('freeze is idempotent and does nothing after destroy', () => {
    const { provider } = create()
    connectAndSession()
    provider.destroy()
    expect(() => {
      provider.freeze()
      provider.freeze()
    }).not.toThrow()
  })
})
