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
