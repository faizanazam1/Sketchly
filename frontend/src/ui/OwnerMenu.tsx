import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import {
  clearRemovals,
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
import { Modal } from './Modal'
import { useOwnerSecret } from './useOwnerSecret'
import './OwnerMenu.css'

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
 * lock, let removed people back in, replace the Edit or View link, set each link's expiry, and delete the Board
 * after confirmation.
 */
export function OwnerMenu({ secret, session, locked, replacement, onLinkReplaced, onDeleted }: OwnerMenuProps) {
  const ownerSecret = useOwnerSecret(secret, session)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [settings, setSettings] = useState<OwnerBoardSettings | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // Open straight away when this page has just replaced a link, so the new link is in view.
  const [open, setOpen] = useState(() => replacement !== null)

  // Read again each time the menu opens: the removed count changes from the People panel.
  useEffect(() => {
    if (ownerSecret === null || !open) return
    let cancelled = false
    getOwnerBoard(ownerSecret)
      .then((board) => {
        if (!cancelled) setSettings(board)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [ownerSecret, open])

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

  const letRemovedBackIn = () =>
    run(async () => {
      const cleared = await clearRemovals(ownerSecret)
      setSettings((current) => (current ? { ...current, removedCount: 0 } : current))
      return cleared === 1 ? '1 removed browser can join again' : `${cleared} removed browsers can join again`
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
    <div role="group" aria-label="Owner menu" data-testid="owner-menu" className="owner-menu">
      <button
        type="button"
        data-testid="owner-menu-toggle"
        className="owner-menu__toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Owner{locked ? ' (locked)' : ''}
        <ChevronDown size={16} strokeWidth={1.75} className="owner-menu__chevron" />
      </button>
      {open && (
        <div className="owner-menu__panel" data-testid="owner-menu-panel">
          <section className="owner-menu__section" aria-labelledby="owner-menu-board">
            <h3 id="owner-menu-board" className="owner-menu__heading">
              Board
            </h3>
            <div className="owner-menu__row">
              <span className="owner-menu__muted">{locked ? 'Locked: editing is off' : 'Open to editors'}</span>
              <button type="button" data-testid="owner-lock-toggle" disabled={busy} onClick={() => void toggleLock()}>
                {locked ? 'Unlock Board' : 'Lock Board'}
              </button>
            </div>
          </section>

          <section className="owner-menu__section" aria-labelledby="owner-menu-people">
            <h3 id="owner-menu-people" className="owner-menu__heading">
              People
            </h3>
            <div className="owner-menu__row">
              <span className="owner-menu__muted" data-testid="removed-count">
                {settings === null
                  ? 'Remove people from the People list'
                  : settings.removedCount === 0
                    ? 'Nobody removed'
                    : `${settings.removedCount} removed`}
              </span>
              <button
                type="button"
                data-testid="let-removed-back"
                disabled={busy || !settings || settings.removedCount === 0}
                onClick={() => void letRemovedBackIn()}
              >
                Let them back in
              </button>
            </div>
          </section>

          <section className="owner-menu__section" aria-labelledby="owner-menu-links">
            <h3 id="owner-menu-links" className="owner-menu__heading">
              Links
            </h3>
            <button type="button" data-testid="copy-owner-link" onClick={() => void copyOwnerLink()}>
              Copy Owner link
            </button>
            {replacement !== null && (
              <div
                role="group"
                aria-label="Replaced link"
                data-testid="replaced-link"
                className="owner-menu__replaced"
              >
                <span className="owner-menu__muted">New {LINK_LABEL[replacement.link]} link:</span>
                <input
                  readOnly
                  aria-label="New link"
                  data-testid="replaced-link-value"
                  value={replacement.url}
                  onFocus={(event) => event.currentTarget.select()}
                  className="owner-menu__replaced-input"
                />
                <button type="button" data-testid="replaced-link-copy" onClick={() => void copyReplacement()}>
                  Copy new link
                </button>
              </div>
            )}
            <LinkRow
              link="edit"
              expiresAt={settings?.editExpiresAt ?? null}
              loaded={settings !== null}
              busy={busy}
              onReplace={() => void replace('edit')}
              onExpiry={(days) => void changeExpiry('edit', days)}
            />
            <LinkRow
              link="view"
              expiresAt={settings?.viewExpiresAt ?? null}
              loaded={settings !== null}
              busy={busy}
              onReplace={() => void replace('view')}
              onExpiry={(days) => void changeExpiry('view', days)}
            />
          </section>

          <section className="owner-menu__section owner-menu__danger" aria-labelledby="owner-menu-danger">
            <h3 id="owner-menu-danger" className="owner-menu__heading">
              Danger zone
            </h3>
            <button
              type="button"
              className="button-danger"
              data-testid="delete-board"
              disabled={busy}
              onClick={() => setConfirmingDelete(true)}
            >
              Delete Board
            </button>
          </section>

          <div className="owner-menu__footer">
            <span role="status" data-testid="owner-menu-status" className="owner-menu__status">
              {status}
            </span>
            <button type="button" className="button-ghost" data-testid="owner-menu-close" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          {confirmingDelete && (
            <Modal titleId="delete-board-title" testId="delete-dialog" onClose={() => setConfirmingDelete(false)}>
              <h2 id="delete-board-title">Delete this Board?</h2>
              <p>
                Everything on the Board is removed for good, and everyone using it is disconnected. This cannot be undone.
              </p>
              <div className="modal__actions">
                <button type="button" data-autofocus data-testid="delete-cancel" onClick={() => setConfirmingDelete(false)}>
                  Cancel
                </button>
                <button type="button" className="button-danger button-danger--solid" data-testid="delete-confirm" disabled={busy} onClick={() => void deleteThisBoard()}>
                  Delete Board
                </button>
              </div>
            </Modal>
          )}
        </div>
      )}
    </div>
  )
}

interface LinkRowProps {
  readonly link: ReplaceableLink
  readonly expiresAt: string | null
  readonly loaded: boolean
  readonly busy: boolean
  readonly onReplace: () => void
  readonly onExpiry: (days: ExpiryDays) => void
}

/** One offered link: replace it, and see and change when it expires. */
function LinkRow({ link, expiresAt, loaded, busy, onReplace, onExpiry }: LinkRowProps) {
  const current = !loaded
    ? ''
    : expiresAt === null
      ? 'Never expires'
      : `Expires ${new Date(expiresAt).toLocaleString()}`
  return (
    <div className="owner-menu__link" data-testid={`expiry-${link}`}>
      <div className="owner-menu__row">
        <span className="owner-menu__link-name">{LINK_LABEL[link]} link</span>
        <button
          type="button"
          data-testid={`replace-${link}-link`}
          disabled={busy}
          onClick={onReplace}
        >
          Replace {LINK_LABEL[link]} link
        </button>
      </div>
      <div className="owner-menu__row">
        <span className="owner-menu__muted" data-testid={`expiry-${link}-current`}>
          {current}
        </span>
        <select
          aria-label={`${LINK_LABEL[link]} link expiry`}
          data-testid={`expiry-${link}-select`}
          value=""
          disabled={busy || !loaded}
          onChange={(event) => {
            const days = parseExpiry(event.currentTarget.value)
            if (days !== undefined) onExpiry(days)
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
      </div>
    </div>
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

