import { apiBaseUrl } from './config'

/** Response of `POST /api/boards`. Secrets are shown once and never stored in plain text. */
export interface CreatedBoard {
  readonly boardId: string
  readonly editSecret: string
  readonly viewSecret: string
  readonly ownerSecret: string
}

/** Why `POST /api/boards` failed: the database is over its size limit, or anything else. */
export class CreateBoardError extends Error {
  constructor(
    readonly reason: 'storage_full' | 'failed',
    readonly status: number,
  ) {
    super(
      reason === 'storage_full'
        ? "New Boards can't be created right now: storage is nearly full"
        : `Creating the Board failed (HTTP ${status})`,
    )
    this.name = 'CreateBoardError'
  }
}

export async function createBoard(baseUrl: string = apiBaseUrl()): Promise<CreatedBoard> {
  const response = await fetch(`${baseUrl}/api/boards`, { method: 'POST' })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    const reason = response.status === 503 && body?.error === 'storage_full' ? 'storage_full' : 'failed'
    throw new CreateBoardError(reason, response.status)
  }
  return (await response.json()) as CreatedBoard
}

/** The WebSocket endpoint for `baseUrl`. It carries no secret: auth is the first message. */
export function webSocketUrl(baseUrl: string = apiBaseUrl()): string {
  const url = new URL('/api/ws', baseUrl)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}

/**
 * Lock or unlock the Board with its Owner secret. The secret travels in the Authorization header,
 * never in the URL. Resolves to the Board's locked state after the change.
 */
export async function setBoardLocked(
  ownerSecret: string,
  locked: boolean,
  baseUrl: string = apiBaseUrl(),
): Promise<boolean> {
  const response = await fetch(`${baseUrl}/api/owner/${locked ? 'lock' : 'unlock'}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerSecret}` },
  })
  if (!response.ok) {
    throw new Error(`Changing the lock failed (HTTP ${response.status})`)
  }
  const body = (await response.json()) as { locked: boolean }
  return body.locked
}

/** The two links the Owner can replace and set an expiry on. The Owner link never expires. */
export type ReplaceableLink = 'edit' | 'view'

/** Days until a link expires, or null for never. */
export type ExpiryDays = 1 | 7 | 30 | null

/** What the Owner sees about the Board: its lock and the expiry of each replaceable link (ISO times, or null). */
export interface OwnerBoardSettings {
  readonly locked: boolean
  readonly editExpiresAt: string | null
  readonly viewExpiresAt: string | null
  /** How many browsers the Owner removed and has not let back in. */
  readonly removedCount: number
}

/** One Owner request. The Owner secret travels only in the Authorization header. */
async function ownerRequest(
  ownerSecret: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body: unknown,
  baseUrl: string,
): Promise<Response> {
  const headers: Record<string, string> = { Authorization: `Bearer ${ownerSecret}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${baseUrl}/api/owner${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(`The Owner action failed (HTTP ${response.status})`)
  }
  return response
}

/** The Board's lock state and link expiries, for the Owner menu. */
export async function getOwnerBoard(ownerSecret: string, baseUrl: string = apiBaseUrl()): Promise<OwnerBoardSettings> {
  const response = await ownerRequest(ownerSecret, 'GET', '/board', undefined, baseUrl)
  return (await response.json()) as OwnerBoardSettings
}

/** Replace the Edit or View link. Resolves to the new link secret; the old one stops working at once. */
export async function replaceLink(
  ownerSecret: string,
  link: ReplaceableLink,
  baseUrl: string = apiBaseUrl(),
): Promise<string> {
  const response = await ownerRequest(ownerSecret, 'POST', `/links/${link}/replace`, undefined, baseUrl)
  const body = (await response.json()) as { secret: string }
  return body.secret
}

/** Set a link's expiry: never (null), 1, 7 or 30 days. Resolves to the new expiry (ISO), or null. */
export async function setLinkExpiry(
  ownerSecret: string,
  link: ReplaceableLink,
  days: ExpiryDays,
  baseUrl: string = apiBaseUrl(),
): Promise<string | null> {
  const response = await ownerRequest(ownerSecret, 'PUT', `/links/${link}/expiry`, { days }, baseUrl)
  const body = (await response.json()) as { expiresAt: string | null }
  return body.expiresAt
}

/** Delete the Board with everything in it. Every connected Participant is disconnected. */
export async function deleteBoard(ownerSecret: string, baseUrl: string = apiBaseUrl()): Promise<void> {
  await ownerRequest(ownerSecret, 'DELETE', '/board', undefined, baseUrl)
}

/**
 * Remove the Participant with this Presence client ID: it is disconnected, and its browser cannot open the
 * Board again until the Owner lets removed people back in. `byBrowser` is the Owner's own browser ID, whose
 * tabs are never removed. Resolves to whether the browser is kept out (false for a client that sent no ID).
 */
export async function removeParticipant(
  ownerSecret: string,
  clientId: number,
  byBrowser: string,
  baseUrl: string = apiBaseUrl(),
): Promise<boolean> {
  const response = await ownerRequest(ownerSecret, 'POST', `/participants/${clientId}/remove`, { byBrowser }, baseUrl)
  const body = (await response.json()) as { keptOut: boolean }
  return body.keptOut
}

/** Let every removed browser open the Board again. Resolves to how many there were. */
export async function clearRemovals(ownerSecret: string, baseUrl: string = apiBaseUrl()): Promise<number> {
  const response = await ownerRequest(ownerSecret, 'DELETE', '/removals', undefined, baseUrl)
  const body = (await response.json()) as { cleared: number }
  return body.cleared
}
