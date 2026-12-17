import { apiBaseUrl } from './config'

/** Response of `POST /api/boards`. Secrets are shown once and never stored in plain text. */
export interface CreatedBoard {
  readonly boardId: string
  readonly editSecret: string
  readonly viewSecret: string
  readonly ownerSecret: string
}

export async function createBoard(baseUrl: string = apiBaseUrl()): Promise<CreatedBoard> {
  const response = await fetch(`${baseUrl}/api/boards`, { method: 'POST' })
  if (!response.ok) {
    throw new Error(`Creating the Board failed (HTTP ${response.status})`)
  }
  return (await response.json()) as CreatedBoard
}

/** The WebSocket endpoint for `baseUrl`. It carries no secret: auth is the first message. */
export function webSocketUrl(baseUrl: string = apiBaseUrl()): string {
  const url = new URL('/api/ws', baseUrl)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}
