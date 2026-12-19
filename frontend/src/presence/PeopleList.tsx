import { useState } from 'react'
import { UserX } from 'lucide-react'
import './presence.css'
import type { RemotePresence } from './Presence'
import type { Identity } from './identity'
import { Modal } from '../ui/Modal'

interface PeopleListProps {
  /** This tab's Participant. */
  readonly self: Identity
  readonly selfRole: 'editor' | 'viewer'
  readonly remotes: readonly RemotePresence[]
  /** Opens the name dialog for this Participant. */
  readonly onRename: () => void
  /**
   * Given only to the Owner: remove a Participant. Resolves to the message to show; rejects with one if
   * the removal failed.
   */
  readonly onRemove?: (remote: RemotePresence) => Promise<string>
}

/**
 * Everyone with the Board open, one entry per tab. This tab is first and marked "you". Viewers get a
 * "viewing" badge. The Owner gets a Remove button on everyone else, with a confirmation.
 */
export function PeopleList({ self, selfRole, remotes, onRename, onRemove }: PeopleListProps) {
  const [confirming, setConfirming] = useState<RemotePresence | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  const remove = async (remote: RemotePresence) => {
    if (!onRemove) return
    setBusy(true)
    try {
      setStatus(await onRemove(remote))
    } catch (failure) {
      setStatus(failure instanceof Error ? failure.message : `Could not remove ${remote.name}`)
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  return (
    <aside className="people" aria-label="People on this Board">
      <h2 className="people__heading">People</h2>
      <ul data-testid="people-list">
        <li data-testid="participant" data-self="true" data-role={selfRole}>
          <span className="people__avatar" style={{ background: self.colour }} aria-hidden="true">
            {initial(self.name)}
          </span>
          <button type="button" className="people__name" data-testid="own-name" onClick={onRename}>
            {self.name}
          </button>
          <span className="people__muted">(you)</span>
          {selfRole === 'viewer' && <ViewingBadge />}
        </li>
        {remotes.map((remote) => (
          <li key={remote.clientId} data-testid="participant" data-self="false" data-role={remote.role}>
            <span className="people__avatar" style={{ background: remote.colour }} aria-hidden="true">
              {initial(remote.name)}
            </span>
            <span className="people__remote-name">{remote.name}</span>
            {remote.role === 'viewer' && <ViewingBadge />}
            {onRemove && (
              <button
                type="button"
                className="people__remove"
                data-testid="remove-participant"
                aria-label={`Remove ${remote.name}`}
                title={`Remove ${remote.name}`}
                onClick={() => setConfirming(remote)}
              >
                <UserX size={15} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {status && (
        <p role="status" className="people__status" data-testid="people-status">
          {status}
        </p>
      )}
      {confirming && (
        <Modal titleId="remove-participant-title" testId="remove-dialog" onClose={() => setConfirming(null)}>
          <h2 id="remove-participant-title">Remove {confirming.name}?</h2>
          <p>
            {confirming.name} is disconnected at once and can&apos;t open this Board again from that browser, with any
            link, until you let removed people back in from the Owner menu.
          </p>
          <p>
            Someone with the link can still join from another browser. To shut a link off for everyone, replace it in
            the Owner menu.
          </p>
          <div className="modal__actions">
            <button type="button" data-autofocus data-testid="remove-cancel" onClick={() => setConfirming(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="button-danger button-danger--solid"
              data-testid="remove-confirm"
              disabled={busy}
              onClick={() => void remove(confirming)}
            >
              Remove
            </button>
          </div>
        </Modal>
      )}
    </aside>
  )
}

/** The first letter of a name, for the Participant's avatar. */
function initial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?'
}

function ViewingBadge() {
  return (
    <span className="people__badge" data-testid="viewing-badge">
      viewing
    </span>
  )
}
