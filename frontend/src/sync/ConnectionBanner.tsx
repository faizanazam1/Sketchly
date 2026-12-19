import type { ConnectionState } from './useBoardConnection'
import './ConnectionBanner.css'

const TEXT: Record<ConnectionState, string> = {
  connected: 'Connected',
  connecting: 'Connecting...',
  offline: 'Offline. Edits stay on this device and sync when you reconnect.',
}

/** Shows the connection state of the open Board: a coloured dot and its label. */
export default function ConnectionBanner({ status }: { status: ConnectionState }) {
  return (
    <p role="status" data-testid="connection-status" data-status={status} className="connection-status" title={TEXT[status]}>
      <span className="connection-status__dot" aria-hidden="true" />
      <span className="connection-status__label">{TEXT[status]}</span>
    </p>
  )
}
