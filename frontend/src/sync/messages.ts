/** Session info the server sends after a successful auth message. */
export interface SessionInfo {
  readonly boardId: string
  readonly role: 'editor' | 'viewer'
  readonly owner: boolean
  readonly locked: boolean
  readonly overLimit: boolean
}
