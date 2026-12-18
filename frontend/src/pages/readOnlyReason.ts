import type { ParticipantRole } from '../sync/useBoardConnection'

/** Shown to Viewers: the View link never changes the Board. */
export const VIEWER_READ_ONLY_REASON = "You're viewing this Board — editing is off"

/** Shown to everyone once the Board is at its size limit. */
export const OVER_LIMIT_READ_ONLY_REASON = 'This Board is full (40 MB limit) and is now read-only'

/** Shown to everyone while the Owner has locked the Board. */
export const LOCKED_READ_ONLY_REASON = 'This Board is locked by its Owner'

/** Shown in a tab whose changes the server refused: they are not saved, so editing is off until discarded. */
export const REFUSED_READ_ONLY_REASON = 'Changes in this tab are not saved to the Board, so editing is off'

/**
 * Why editing is off for this Participant, or null when it is on. A Locked Board and a Board at
 * its size limit are read-only for everyone (the lock is named first: it is the Owner's choice and
 * can be undone); a Viewer is read-only otherwise.
 */
export function readOnlyReasonFor(role: ParticipantRole, overLimit: boolean, locked = false): string | null {
  if (locked) return LOCKED_READ_ONLY_REASON
  if (overLimit) return OVER_LIMIT_READ_ONLY_REASON
  return role === 'viewer' ? VIEWER_READ_ONLY_REASON : null
}
