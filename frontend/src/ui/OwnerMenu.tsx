import { useEffect, useState } from 'react'
import { setBoardLocked } from '../api'
import type { SessionInfo } from '../sync/messages'
import * as localCopy from '../sync/localCopy'
import { copyText } from './CopyLinks'

interface OwnerMenuProps {
  /** The link secret this tab opened the Board with. */
  readonly secret: string
  /** The server's session message, once it has arrived. */
  readonly session: SessionInfo | null
  /** Whether the Board is locked, as this tab knows it. */
  readonly locked: boolean
}

/**
 * The Owner menu. It shows in any browser that holds the Owner secret for this Board: the creator's
 * browser (remembered in the local registry), or a tab opened through the Owner link, which is then
 * remembered too. Its actions use the Owner endpoints with the Owner secret in the Authorization header.
 * Later Owner actions (replace links, expiry, delete) are added to this menu.
 */
export function OwnerMenu({ secret, session, locked }: OwnerMenuProps) {
  const ownerSecret = useOwnerSecret(secret, session)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  if (ownerSecret === null) return null

  const toggleLock = async () => {
    setBusy(true)
    setStatus('')
    try {
      const nowLocked = await setBoardLocked(ownerSecret, !locked)
      setStatus(nowLocked ? 'Board locked' : 'Board unlocked')
    } catch (failure) {
      setStatus(failure instanceof Error ? failure.message : 'Changing the lock failed')
    } finally {
      setBusy(false)
    }
  }

  const copyOwnerLink = async () => {
    const ok = await copyText(`${window.location.origin}/board#${ownerSecret}`)
    setStatus(ok ? 'Owner link copied' : 'Copying failed; open the Owner link from its bookmark')
  }

  return (
    <div role="group" aria-label="Owner menu" data-testid="owner-menu" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '8px 0' }}>
      <span>Owner:</span>
      <button type="button" data-testid="owner-lock-toggle" disabled={busy} onClick={() => void toggleLock()}>
        {locked ? 'Unlock Board' : 'Lock Board'}
      </button>
      <button type="button" data-testid="copy-owner-link" onClick={() => void copyOwnerLink()}>
        Copy Owner link
      </button>
      <span role="status" data-testid="owner-menu-status">
        {status}
      </span>
    </div>
  )
}

/**
 * The Owner secret this browser holds for the Board, or null. A tab opened through the Owner link
 * holds it by definition; it is remembered in the registry so the menu survives a reload.
 */
function useOwnerSecret(secret: string, session: SessionInfo | null): string | null {
  const openedAsOwner = session?.owner === true
  const [stored, setStored] = useState<string | null>(null)

  useEffect(() => {
    if (openedAsOwner) {
      void localCopy.recordOwnerSecret(secret, secret)
      return
    }
    let cancelled = false
    void localCopy.getOwnerSecret(secret).then((value) => {
      if (!cancelled) setStored(value ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [secret, openedAsOwner])

  return openedAsOwner ? secret : stored
}
