import { useEffect, useState } from 'react'
import { BoardModel } from '../board/BoardModel'
import { webSocketUrl } from '../api'
import { apiBaseUrl } from '../config'
import { waitForServer } from '../health'
import * as localCopy from './localCopy'
import { WebsocketProvider, type ProviderStatus, type SessionInfo } from './WebsocketProvider'

/** What the user sees about the connection: the banner's three states. */
export type ConnectionState = 'connected' | 'connecting' | 'offline'

export type BoardConnection =
  | { readonly phase: 'loading' }
  /** No local copy and the server has not answered yet. */
  | { readonly phase: 'waking' }
  | {
      readonly phase: 'ready'
      readonly board: BoardModel
      readonly status: ConnectionState
      readonly session: SessionInfo | null
    }
  | { readonly phase: 'notFound' }

type Internal =
  | { readonly phase: 'loading' | 'waking' | 'notFound' }
  | {
      readonly phase: 'ready'
      readonly board: BoardModel
      readonly providerStatus: ProviderStatus
      readonly session: SessionInfo | null
    }

/**
 * Bootstraps one Board page: opens the local copy, connects in the background, and tracks status.
 * With a local copy the Board renders at once. Without one, the page waits for the server first.
 */
export function useBoardConnection(secret: string): BoardConnection {
  const [internal, setInternal] = useState<Internal>({ phase: 'loading' })
  const online = useOnlineStatus()

  useEffect(() => {
    const controller = new AbortController()
    let copy: localCopy.LocalCopy | null = null
    let provider: WebsocketProvider | null = null

    void (async () => {
      if (!(await localCopy.has(secret))) {
        setInternal({ phase: 'waking' })
        const reachable = await waitForServer({ baseUrl: apiBaseUrl(), signal: controller.signal })
        if (!reachable) return
      }
      const board = new BoardModel()
      const opened = await localCopy.open(secret, board.doc)
      copy = opened
      await opened.whenLoaded
      if (controller.signal.aborted) return

      provider = new WebsocketProvider({ url: webSocketUrl(), secret, doc: board.doc })
      const current = provider
      current.on('status', (providerStatus) =>
        setInternal((prev) => (prev.phase === 'ready' ? { ...prev, providerStatus } : prev)),
      )
      current.on('session', (session) => {
        setInternal((prev) => (prev.phase === 'ready' ? { ...prev, session } : prev))
        void localCopy.setBoardId(secret, session.boardId)
      })
      current.on('closed', ({ code }) => {
        if (code === 4404) setInternal({ phase: 'notFound' })
      })
      setInternal({ phase: 'ready', board, providerStatus: current.status, session: null })
    })()

    return () => {
      controller.abort()
      provider?.destroy()
      copy?.close()
    }
  }, [secret])

  if (internal.phase !== 'ready') return internal
  return {
    phase: 'ready',
    board: internal.board,
    status: online ? internal.providerStatus : 'offline',
    session: internal.session,
  }
}

/** Tracks the browser's own online flag, updated by the window 'online' and 'offline' events. */
function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}
