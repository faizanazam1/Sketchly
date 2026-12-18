import type { RefusalReason } from './WebsocketProvider'

/** Plain words for why the server refused this tab's changes. */
export function refusalMessage(reason: RefusalReason): string {
  switch (reason) {
    case 'locked':
      return 'The Owner locked this Board, so your changes were not saved.'
    case 'too_large':
      return 'The Board is over its size limit, so your changes were not saved.'
    case 'viewer':
      return 'This link is view-only, so your changes were not saved.'
  }
}
