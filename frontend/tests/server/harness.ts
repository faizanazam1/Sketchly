import { inject } from 'vitest'
import { createBoard, webSocketUrl, type CreatedBoard } from '../../src/api'
import { BoardModel } from '../../src/board/BoardModel'
import { WebsocketProvider, type ProviderEvents } from '../../src/sync/WebsocketProvider'
import { readState, serverBaseUrl, type ServerState } from './support'

/** The running test server; re-read from the state file so restarts are visible. */
export function currentServer(): ServerState {
  return readState(inject('stateFile'))
}

export function serverUrl(): string {
  return serverBaseUrl(currentServer())
}

export function newBoard(): Promise<CreatedBoard> {
  return createBoard(serverUrl())
}

/** A Node client built on the Board model and the real WebsocketProvider. */
export class TestClient {
  readonly model = new BoardModel()
  readonly provider: WebsocketProvider
  readonly controls: ProviderEvents['control'][] = []

  /** `baseUrl` points the client at a server other than the shared test server; `browserId` is sent with auth. */
  constructor(
    secret: string,
    options: { WebSocketImpl?: typeof WebSocket; baseUrl?: string; browserId?: string } = {},
  ) {
    this.provider = new WebsocketProvider({
      url: webSocketUrl(options.baseUrl ?? serverUrl()),
      secret,
      browserId: options.browserId,
      doc: this.model.doc,
      WebSocketImpl: options.WebSocketImpl ?? WebSocket,
      minBackoffMs: 50,
      maxBackoffMs: 200,
    })
    this.provider.on('control', (message) => this.controls.push(message))
  }

  /** Resolves once this connection has completed its sync handshake. */
  async synced(timeoutMs = 10_000): Promise<void> {
    await withTimeout(this.provider.whenSynced(), timeoutMs, 'client did not sync')
  }

  close(): void {
    this.provider.destroy()
  }
}

export async function waitFor(
  condition: () => boolean,
  timeoutMs = 10_000,
  message = 'condition not met',
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(message)
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
