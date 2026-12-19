/**
 * Why the server disconnected this Participant. The server sends a `disconnect` control message and
 * then closes the socket with the matching code (see docs/implementation.md).
 */
export type DisconnectReason = 'link_replaced' | 'link_expired' | 'deleted' | 'removed'

const MESSAGES: Record<DisconnectReason, string> = {
  link_replaced: 'The Owner replaced this link, so it no longer works. Ask them for the new one.',
  link_expired: 'This link has expired.',
  deleted: 'This Board was deleted by its Owner.',
  removed: 'The Owner removed you from this Board.',
}

/** The plain-words explanation shown to the Participant. */
export function disconnectMessage(reason: DisconnectReason): string {
  return MESSAGES[reason]
}

/** The reason a terminal close code stands for, or null for any other code. */
export function reasonForCloseCode(code: number): DisconnectReason | null {
  if (code === 4410) return 'link_replaced'
  if (code === 4411) return 'link_expired'
  if (code === 4412) return 'deleted'
  if (code === 4413) return 'removed'
  return null
}
