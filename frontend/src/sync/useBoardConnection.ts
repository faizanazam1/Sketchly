import { useEffect, useState } from 'react'
import type { Awareness } from 'y-protocols/awareness'
import { BoardModel } from '../board/BoardModel'
import { webSocketUrl } from '../api'
import { apiBaseUrl } from '../config'
import { waitForServer } from '../health'
import * as localCopy from './localCopy'
import {
  WebsocketProvider,
  type ProviderStatus,
  type SessionInfo,
  type RefusalReason,
} from './WebsocketProvider'

/** What the user sees about the connection: the banner's three states. */
export type ConnectionState = 'connected' | 'connecting' | 'offline'

/** The role this tab acts with: from the server's session message, else the role remembered for the link. */
export type ParticipantRole = 'editor' | 'viewer'

export type BoardConnection =
  | { readonly phase: 'loading' }
  /** No local copy and the server has not answered yet. */
  | { readonly phase: 'waking' }
  | {
      readonly phase: 'ready'
      readonly board: BoardModel
      readonly status: ConnectionState
      readonly session: SessionInfo | null
      readonly role: ParticipantRole
      /** Whether the Board is locked by its Owner, as the server last said (session or a lock push). */
      readonly locked: boolean
      /** The server's latest `refused` reason for this tab's updates, until the next one. */
      readonly refusal: RefusalReason | null
      /** The Board is at or over its size limit: it is read-only for everyone. */
      readonly overLimit: boolean
      /** Presence for this Board; the provider owns it and removes this tab's state on destroy. */
      readonly awareness: Awareness
    }
  | { readonly phase: 'notFound' }
  /** The Board already has its maximum number of Participants (close 4409). */
  | { readonly phase: 'full' }

type Internal =
  | { readonly phase: 'loading' | 'waking' | 'notFound' | 'full' }
  | {
      readonly phase: 'ready'
      readonly board: BoardModel
      readonly providerStatus: ProviderStatus
      readonly session: SessionInfo | null
      readonly locked: boolean
      readonly rememberedRole: ParticipantRole
      readonly refusal: RefusalReason | null
      readonly overLimit: boolean
      readonly awareness: Awareness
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

      const rememberedRole = (await localCopy.getRole(secret)) ?? 'editor'
      if (controller.signal.aborted) return

      provider = new WebsocketProvider({ url: webSocketUrl(), secret, doc: board.doc })
      const current = provider
      current.on('status', (providerStatus) =>
        setInternal((prev) => (prev.phase === 'ready' ? { ...prev, providerStatus } : prev)),
      )
      current.on('session', (session) => {
        setInternal((prev) =>
          prev.phase === 'ready'
            ? { ...prev, session, locked: session.locked, overLimit: session.overLimit }
            : prev,
        )
        void localCopy.setBoardId(secret, session.boardId)
        void localCopy.setRole(secret, session.role)
      })
      current.on('control', (message) => {
        if (message.type === 'refused') {
          setInternal((prev) => (prev.phase === 'ready' ? { ...prev, refusal: message.reason } : prev))
        }
        if (message.type === 'lock') {
          setInternal((prev) => (prev.phase === 'ready' ? { ...prev, locked: message.locked } : prev))
        }
        if (message.type === 'overLimit') {
          setInternal((prev) => (prev.phase === 'ready' ? { ...prev, overLimit: message.overLimit } : prev))
        }
      })
      current.on('closed', ({ code }) => {
        if (code === 4404) setInternal({ phase: 'notFound' })
        if (code === 4409) setInternal({ phase: 'full' })
      })
      setInternal({
        phase: 'ready',
        board,
        providerStatus: current.status,
        session: null,
        locked: false,
        rememberedRole,
        refusal: null,
        overLimit: false,
        awareness: current.awareness,
      })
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
    role: internal.session?.role ?? internal.rememberedRole,
    locked: internal.locked,
    refusal: internal.refusal,
    overLimit: internal.overLimit,
    awareness: internal.awareness,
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
