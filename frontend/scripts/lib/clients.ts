/** A Board copy connected through the real WebsocketProvider, for the measurement scripts. */
import { webSocketUrl } from '../../src/api'
import { BoardModel } from '../../src/board/BoardModel'
import { WebsocketProvider } from '../../src/sync/WebsocketProvider'
import { errorMessage } from './common'

export interface Participant {
  readonly model: BoardModel
  readonly provider: WebsocketProvider
  close(): void
}

/** Connects a copy with the Edit (or View) secret and resolves once its sync handshake is done. */
export async function connect(baseUrl: string, secret: string, timeoutMs = 30_000): Promise<Participant> {
  const model = new BoardModel()
  const provider = new WebsocketProvider({
    url: webSocketUrl(baseUrl),
    secret,
    doc: model.doc,
    WebSocketImpl: WebSocket,
    minBackoffMs: 50,
    maxBackoffMs: 200,
  })
  try {
    await Promise.race([
      provider.whenSynced(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no sync')), timeoutMs)),
    ])
  } catch (error) {
    provider.destroy()
    throw new Error(`could not sync with ${baseUrl}: ${errorMessage(error)}`, { cause: error })
  }
  return { model, provider, close: () => provider.destroy() }
}
