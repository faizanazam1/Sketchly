import { useCallback, useEffect, useRef, useState } from 'react'
import type { Awareness } from 'y-protocols/awareness'
import { BoardModel } from '../board/BoardModel'
import { webSocketUrl } from '../api'
import { apiBaseUrl } from '../config'
import { waitForServer } from '../health'
import { browserId } from '../presence/identity'
import * as localCopy from './localCopy'
import { reasonForCloseCode, type DisconnectReason } from './disconnect'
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
      /** Why the server disconnected this tab (its link was replaced or expired). The tab stays read-only. */
      readonly disconnect: DisconnectReason | null
      /** Presence for this Board; the provider owns it and removes this tab's state on destroy. */
      readonly awareness: Awareness
      /**
       * Throw away this tab's local changes: the local copy is emptied and the Board is reloaded from the
       * server. Used after a refusal. The old copy is never written back.
       */
      readonly discardLocalChanges: () => void
    }
  /** The Board is not there for this link: unknown, deleted, or its link expired before connecting. */
  | { readonly phase: 'notFound'; readonly reason: DisconnectReason | null }
  /** The Board already has its maximum number of Participants (close 4409). */
  | { readonly phase: 'full' }

type Internal =
  | { readonly phase: 'loading' | 'waking' | 'full' }
  | { readonly phase: 'notFound'; readonly reason: DisconnectReason | null }
  | {
      readonly phase: 'ready'
      readonly board: BoardModel
      readonly providerStatus: ProviderStatus
      readonly session: SessionInfo | null
      readonly locked: boolean
      readonly rememberedRole: ParticipantRole
      readonly refusal: RefusalReason | null
      readonly overLimit: boolean
      readonly disconnect: DisconnectReason | null
      readonly awareness: Awareness
    }

/**
 * Bootstraps one Board page: opens the local copy, connects in the background, and tracks status.
 * With a local copy the Board renders at once. Without one, the page waits for the server first.
 */
export function useBoardConnection(secret: string): BoardConnection {
  const [internal, setInternal] = useState<Internal>({ phase: 'loading' })
  // Bumped by discardLocalChanges to run the bootstrap effect again with an emptied local copy.
  const [generation, setGeneration] = useState(0)
  const discardRequested = useRef(false)
  const online = useOnlineStatus()

  const discardLocalChanges = useCallback(() => {
    discardRequested.current = true
    setInternal({ phase: 'loading' })
    setGeneration((value) => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const discarding = discardRequested.current
    discardRequested.current = false
    let copy: localCopy.LocalCopy | null = null
    let provider: WebsocketProvider | null = null

    void (async () => {
      // The previous copy was closed by the cleanup below, so emptying it cannot race with its writes.
      if (discarding) await localCopy.clearData(secret)
      if (controller.signal.aborted) return
      if (!(await localCopy.has(secret))) {
        setInternal({ phase: 'waking' })
        const reachable = await waitForServer({ baseUrl: apiBaseUrl(), signal: controller.signal })
        if (!reachable) return
      }
      const board = new BoardModel(undefined, { authorId: browserId() })
      const opened = await localCopy.open(secret, board.doc)
      copy = opened
      await opened.whenLoaded
      if (controller.signal.aborted) return

      const rememberedRole = (await localCopy.getRole(secret)) ?? 'editor'
      if (controller.signal.aborted) return

      provider = new WebsocketProvider({ url: webSocketUrl(), secret, doc: board.doc, browserId: browserId() })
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
      // The one place that reacts to a server disconnect. A dead link or a deleted Board ends the local copy:
      // it is closed first, so nothing can write it back after the removal.
      const endLocalCopy = () => {
        copy?.close()
        copy = null
      }
      const applyDisconnect = (reason: DisconnectReason) => {
        endLocalCopy()
        if (reason === 'deleted') {
          // Every link's copy of the Board goes, not only this one.
          void localCopy.removeBoard(secret)
          setInternal({ phase: 'notFound', reason })
          return
        }
        void localCopy.remove(secret)
        setInternal((prev) =>
          prev.phase === 'ready' && prev.session !== null
            ? { ...prev, disconnect: reason }
            : { phase: 'notFound', reason },
        )
      }
      current.on('control', (message) => {
        if (message.type === 'disconnect') applyDisconnect(message.reason)
        if (message.type === 'refused') {
          // The local copy now holds changes the Board refused. Empty it at once, so a reload or another
          // tab can never send them again; the in-memory Board stays for "Download my version".
          if (copy !== null) {
            endLocalCopy()
            void localCopy.clearData(secret)
          }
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
        if (code === 4409) setInternal({ phase: 'full' })
        const reason = reasonForCloseCode(code)
        if (reason !== null) {
          applyDisconnect(reason)
        } else if (code === 4404) {
          // The Board does not exist (or this link never did): nothing local is worth keeping.
          endLocalCopy()
          void localCopy.remove(secret)
          setInternal({ phase: 'notFound', reason: null })
        }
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
        disconnect: null,
        awareness: current.awareness,
      })
    })()

    return () => {
      controller.abort()
      provider?.destroy()
      copy?.close()
    }
  }, [secret, generation])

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
    disconnect: internal.disconnect,
    awareness: internal.awareness,
    discardLocalChanges,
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
