import { useEffect, useState } from 'react'
import {
  deleteBoard,
  getOwnerBoard,
  replaceLink,
  setBoardLocked,
  setLinkExpiry,
  type ExpiryDays,
  type OwnerBoardSettings,
  type ReplaceableLink,
} from '../api'
import type { SessionInfo } from '../sync/messages'
import * as localCopy from '../sync/localCopy'
import { copyText } from './CopyLinks'

/** A link the Owner replaced, with its new address. Shown until the Board page changes. */
export interface LinkReplacement {
  readonly link: ReplaceableLink
  readonly secret: string
  /** `<origin>/board#<secret>`: the new link. */
  readonly url: string
  /** The replaced link is the one this tab is using, so the tab must move to the new link. */
  readonly ownTabAffected: boolean
}

const LINK_LABEL: Record<ReplaceableLink, string> = { edit: 'Edit', view: 'View' }

interface OwnerMenuProps {
  /** The link secret this tab opened the Board with. */
  readonly secret: string
  /** The server's session message, once it has arrived. */
  readonly session: SessionInfo | null
  /** Whether the Board is locked, as this tab knows it. */
  readonly locked: boolean
  /** The last link the Owner replaced, if any. */
  readonly replacement: LinkReplacement | null
  readonly onLinkReplaced: (replacement: LinkReplacement) => void
  /** The Board was deleted from this menu. */
  readonly onDeleted: () => void
}

/**
 * The Owner menu. It shows in any browser that holds the Owner secret for this Board: the creator's
 * browser (remembered in the local registry), or a tab opened through the Owner link, which is then
 * remembered too. Its actions use the Owner endpoints with the Owner secret in the Authorization header:
 * lock, replace the Edit or View link, set each link's expiry, and delete the Board after confirmation.
 */
export function OwnerMenu({ secret, session, locked, replacement, onLinkReplaced, onDeleted }: OwnerMenuProps) {
  const ownerSecret = useOwnerSecret(secret, session)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [settings, setSettings] = useState<OwnerBoardSettings | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // Open straight away when this page has just replaced a link, so the new link is in view.
  const [open, setOpen] = useState(() => replacement !== null)

  useEffect(() => {
    if (ownerSecret === null) return
    let cancelled = false
    getOwnerBoard(ownerSecret)
      .then((board) => {
        if (!cancelled) setSettings(board)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [ownerSecret])

  if (ownerSecret === null) return null

  /** Run one Owner action, showing its outcome (or its failure) in the status line. */
  const run = async (work: () => Promise<string>) => {
    setBusy(true)
    setStatus('')
    try {
      setStatus(await work())
    } catch (failure) {
      setStatus(failure instanceof Error ? failure.message : 'The Owner action failed')
    } finally {
      setBusy(false)
    }
  }

  const toggleLock = () =>
    run(async () => {
      const nowLocked = await setBoardLocked(ownerSecret, !locked)
      return nowLocked ? 'Board locked' : 'Board unlocked'
    })

  const copyOwnerLink = async () => {
    const ok = await copyText(linkUrl(ownerSecret))
    setStatus(ok ? 'Owner link copied' : 'Copying failed; open the Owner link from its bookmark')
  }

  const replace = (link: ReplaceableLink) =>
    run(async () => {
      // Read the link this tab uses before it changes, to know whether this tab is affected.
      const known = await localCopy.getKnownLinks(secret)
      const previous = link === 'edit' ? known.editSecret : known.viewSecret
      const newSecret = await replaceLink(ownerSecret, link)
      await localCopy.replaceLinkSecret(ownerSecret, link, newSecret)
      onLinkReplaced({
        link,
        secret: newSecret,
        url: linkUrl(newSecret),
        ownTabAffected: previous === secret,
      })
      return `${LINK_LABEL[link]} link replaced. The old one no longer works.`
    })

  const changeExpiry = (link: ReplaceableLink, days: ExpiryDays) =>
    run(async () => {
      const expiresAt = await setLinkExpiry(ownerSecret, link, days)
      setSettings((previous) =>
        previous === null
          ? previous
          : link === 'edit'
            ? { ...previous, editExpiresAt: expiresAt }
            : { ...previous, viewExpiresAt: expiresAt },
      )
      return expiresAt === null
        ? `${LINK_LABEL[link]} link never expires`
        : `${LINK_LABEL[link]} link expires ${new Date(expiresAt).toLocaleString()}`
    })

  const deleteThisBoard = () =>
    run(async () => {
      await deleteBoard(ownerSecret)
      await localCopy.removeBoard(secret)
      setConfirmingDelete(false)
      onDeleted()
      return 'Board deleted'
    })

  const copyReplacement = async () => {
    if (replacement === null) return
    const ok = await copyText(replacement.url)
    setStatus(ok ? 'New link copied' : 'Copying failed; select the new link and copy it')
  }

  return (
    <div role="group" aria-label="Owner menu" data-testid="owner-menu" style={{ position: 'relative' }}>
      <button
        type="button"
        data-testid="owner-menu-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Owner{locked ? ' (locked)' : ''} {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="owner-menu__panel" data-testid="owner-menu-panel">
          <button type="button" data-testid="owner-lock-toggle" disabled={busy} onClick={() => void toggleLock()}>
            {locked ? 'Unlock Board' : 'Lock Board'}
          </button>
          <button type="button" data-testid="copy-owner-link" onClick={() => void copyOwnerLink()}>
            Copy Owner link
          </button>
          <button type="button" data-testid="replace-edit-link" disabled={busy} onClick={() => void replace('edit')}>
            Replace Edit link
          </button>
          <button type="button" data-testid="replace-view-link" disabled={busy} onClick={() => void replace('view')}>
            Replace View link
          </button>
          <ExpiryControl
            link="edit"
            expiresAt={settings?.editExpiresAt ?? null}
            loaded={settings !== null}
            disabled={busy}
            onChange={(days) => void changeExpiry('edit', days)}
          />
          <ExpiryControl
            link="view"
            expiresAt={settings?.viewExpiresAt ?? null}
            loaded={settings !== null}
            disabled={busy}
            onChange={(days) => void changeExpiry('view', days)}
          />
          <button type="button" data-testid="delete-board" disabled={busy} onClick={() => setConfirmingDelete(true)}>
            Delete Board
          </button>
          <button type="button" data-testid="owner-menu-close" onClick={() => setOpen(false)}>
            Close
          </button>
          <span role="status" data-testid="owner-menu-status">
            {status}
          </span>
          {replacement !== null && (
            <div
              role="group"
              aria-label="Replaced link"
              data-testid="replaced-link"
              style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%' }}
            >
              <span>New {LINK_LABEL[replacement.link]} link:</span>
              <input
                readOnly
                aria-label="New link"
                data-testid="replaced-link-value"
                value={replacement.url}
                onFocus={(event) => event.currentTarget.select()}
                style={{ flex: 1, minWidth: 0, maxWidth: 640 }}
              />
              <button type="button" data-testid="replaced-link-copy" onClick={() => void copyReplacement()}>
                Copy new link
              </button>
            </div>
          )}
          {confirmingDelete && (
            <section role="dialog" aria-labelledby="delete-board-title" data-testid="delete-dialog" style={{ width: '100%' }}>
              <h2 id="delete-board-title" style={{ fontSize: 16, margin: '4px 0' }}>
                Delete this Board?
              </h2>
              <p style={{ margin: '4px 0' }}>
                Everything on the Board is removed for good, and everyone using it is disconnected. This cannot be undone.
              </p>
              <button type="button" data-testid="delete-confirm" disabled={busy} onClick={() => void deleteThisBoard()}>
                Delete Board
              </button>{' '}
              <button type="button" data-testid="delete-cancel" onClick={() => setConfirmingDelete(false)}>
                Cancel
              </button>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

interface ExpiryControlProps {
  readonly link: ReplaceableLink
  readonly expiresAt: string | null
  readonly loaded: boolean
  readonly disabled: boolean
  readonly onChange: (days: ExpiryDays) => void
}

/** The current expiry of one link, and a choice of never, 1, 7 or 30 days. */
function ExpiryControl({ link, expiresAt, loaded, disabled, onChange }: ExpiryControlProps) {
  const current = !loaded
    ? ''
    : expiresAt === null
      ? 'Never expires'
      : `Expires ${new Date(expiresAt).toLocaleString()}`
  return (
    <span data-testid={`expiry-${link}`} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <span>{LINK_LABEL[link]} link:</span>
      <span data-testid={`expiry-${link}-current`}>{current}</span>
      <select
        aria-label={`${LINK_LABEL[link]} link expiry`}
        data-testid={`expiry-${link}-select`}
        value=""
        disabled={disabled || !loaded}
        onChange={(event) => {
          const days = parseExpiry(event.currentTarget.value)
          if (days !== undefined) onChange(days)
        }}
      >
        <option value="" disabled>
          Change expiry…
        </option>
        <option value="never">Never</option>
        <option value="1">1 day</option>
        <option value="7">7 days</option>
        <option value="30">30 days</option>
      </select>
    </span>
  )
}

function parseExpiry(value: string): ExpiryDays | undefined {
  if (value === 'never') return null
  if (value === '1') return 1
  if (value === '7') return 7
  if (value === '30') return 30
  return undefined
}

/** The page address for a link secret. The secret stays in the fragment, so it never reaches a server. */
function linkUrl(secret: string): string {
  return `${window.location.origin}/board#${secret}`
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
