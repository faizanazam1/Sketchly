import './presence.css'
import type { RemotePresence } from './Presence'
import type { Identity } from './identity'

interface PeopleListProps {
  /** This tab's Participant. */
  readonly self: Identity
  readonly selfRole: 'editor' | 'viewer'
  readonly remotes: readonly RemotePresence[]
  /** Opens the name dialog for this Participant. */
  readonly onRename: () => void
}

/** Everyone with the Board open, one entry per tab. This tab is first and marked "you". Viewers get a "viewing" badge. */
export function PeopleList({ self, selfRole, remotes, onRename }: PeopleListProps) {
  return (
    <aside className="people" aria-label="People on this Board">
      <h2>People</h2>
      <ul data-testid="people-list">
        <li data-testid="participant" data-self="true" data-role={selfRole}>
          <span className="people__dot" style={{ background: self.colour }} aria-hidden="true" />
          <button type="button" className="people__name" data-testid="own-name" onClick={onRename}>
            {self.name}
          </button>
          <span className="people__muted">(you)</span>
          {selfRole === 'viewer' && <ViewingBadge />}
        </li>
        {remotes.map((remote) => (
          <li key={remote.clientId} data-testid="participant" data-self="false" data-role={remote.role}>
            <span className="people__dot" style={{ background: remote.colour }} aria-hidden="true" />
            <span>{remote.name}</span>
            {remote.role === 'viewer' && <ViewingBadge />}
          </li>
        ))}
      </ul>
    </aside>
  )
}

function ViewingBadge() {
  return (
    <span className="people__badge" data-testid="viewing-badge">
      viewing
    </span>
  )
}
