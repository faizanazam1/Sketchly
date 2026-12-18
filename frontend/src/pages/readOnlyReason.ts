import type { ParticipantRole } from '../sync/useBoardConnection'

/** Shown to Viewers: the View link never changes the Board. */
export const VIEWER_READ_ONLY_REASON = "You're viewing this Board — editing is off"

/** Shown to everyone once the Board is at its size limit. */
export const OVER_LIMIT_READ_ONLY_REASON = 'This Board is full (40 MB limit) and is now read-only'

/**
 * Why editing is off for this Participant, or null when it is on. A Board at its size limit is
 * read-only for everyone; a Viewer is read-only otherwise. Other reasons (a Locked Board) join here.
 */
export function readOnlyReasonFor(role: ParticipantRole, overLimit: boolean): string | null {
  if (overLimit) return OVER_LIMIT_READ_ONLY_REASON
  return role === 'viewer' ? VIEWER_READ_ONLY_REASON : null
}
