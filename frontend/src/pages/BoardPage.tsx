import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { BoardView } from '../canvas/BoardView'
import { Toolbar } from '../ui/Toolbar'
import { BoardModel } from '../board/BoardModel'
import { webSocketUrl } from '../api'
import { WebsocketProvider, type ProviderStatus, type SessionInfo } from '../sync/WebsocketProvider'
import NotFoundPage from './NotFoundPage'

/** Links shown once, right after the Board was created. */
export interface BoardLinks {
  readonly edit: string
  readonly view: string
  readonly owner: string
}

declare global {
  interface Window {
    /** Test hook: present only in development and test builds. */
    __sketchly?: { board: BoardModel; selectedIds: () => string[] }
  }
}

export default function BoardPage() {
  const location = useLocation()
  const secret = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash
  const links = (location.state as { links?: BoardLinks } | null)?.links
  if (secret.length === 0) return <NotFoundPage />
  return <BoardSession key={secret} secret={secret} links={links} />
}

function BoardSession({ secret, links }: { secret: string; links?: BoardLinks }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<ProviderStatus>('connecting')
  const [session, setSession] = useState<SessionInfo | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [view, setView] = useState<BoardView | null>(null)

  useEffect(() => {
    const board = new BoardModel()
    const provider = new WebsocketProvider({ url: webSocketUrl(), secret, doc: board.doc })
    const unsubscribers = [
      provider.on('status', setStatus),
      provider.on('session', setSession),
      provider.on('closed', ({ code }) => {
        if (code === 4404) setNotFound(true)
      }),
    ]
    const canvas = canvasRef.current
    const view = canvas ? new BoardView(canvas, board) : null
    setView(view)
    if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
      window.__sketchly = { board, selectedIds: () => view?.selection.list() ?? [] }
    }
    return () => {
      setView(null)
      view?.dispose()
      unsubscribers.forEach((unsubscribe) => unsubscribe())
      provider.destroy()
      if (window.__sketchly?.board === board) delete window.__sketchly
    }
  }, [secret])

  if (notFound) return <NotFoundPage />

  return (
    <main className="board-page">
      <p data-testid="connection-status" data-status={status}>
        {status === 'connected' && session ? `Connected as ${session.role}` : 'Connecting...'}
      </p>
      {links && (
        <nav aria-label="Board links">
          <a data-testid="edit-link" href={links.edit}>Edit link</a>{' '}
          <a data-testid="view-link" href={links.view}>View link</a>{' '}
          <a data-testid="owner-link" href={links.owner}>Owner link</a>
        </nav>
      )}
      {view && <Toolbar view={view} />}
      <canvas
        ref={canvasRef}
        data-testid="board-canvas"
        style={{ display: 'block', width: '100%', height: '80vh', touchAction: 'none' }}
      />
    </main>
  )
}
