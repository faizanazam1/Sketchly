import { useEffect, useState } from 'react'
import type { SessionInfo } from '../sync/messages'
import * as localCopy from '../sync/localCopy'

/**
 * The Owner secret this browser holds for the Board, or null. A tab opened through the Owner link
 * holds it by definition; it is remembered in the registry so the menu survives a reload.
 */
export function useOwnerSecret(secret: string, session: SessionInfo | null): string | null {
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
