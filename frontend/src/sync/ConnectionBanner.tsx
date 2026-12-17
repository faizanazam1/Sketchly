import type { ConnectionState } from './useBoardConnection'

const TEXT: Record<ConnectionState, string> = {
  connected: 'Connected',
  connecting: 'Connecting...',
  offline: 'Offline. Edits stay on this device and sync when you reconnect.',
}

/** Shows the connection state of the open Board. */
export default function ConnectionBanner({ status }: { status: ConnectionState }) {
  return (
    <p role="status" data-testid="connection-status" data-status={status}>
      {TEXT[status]}
    </p>
  )
}
