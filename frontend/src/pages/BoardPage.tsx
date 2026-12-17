import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { BoardView, type RedrawStats } from '../canvas/BoardView'
import type { CameraState } from '../canvas/Camera'
import type { BoardModel } from '../board/BoardModel'
import { stressRectangles } from '../dev/stress'
import { ExportMenu } from '../ui/ExportMenu'
import { StylePanel } from '../ui/StylePanel'
import { Toolbar } from '../ui/Toolbar'
import ConnectionBanner from '../sync/ConnectionBanner'
import { useBoardConnection } from '../sync/useBoardConnection'
import NotFoundPage from './NotFoundPage'
import WakingUpScreen from './WakingUpScreen'

/** Links shown once, right after the Board was created. */
export interface BoardLinks {
  readonly edit: string
  readonly view: string
  readonly owner: string
}

declare global {
  interface Window {
    /** Test hook: present only in development and test builds. */
    __sketchly?: {
      board: BoardModel
      selectedIds: () => string[]
      /** This tab's camera (zoom and pan). Local to the tab. */
      camera: () => CameraState
      redrawStats: () => RedrawStats
      resetRedrawStats: () => void
      repaintAll: () => void
    }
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
  const connection = useBoardConnection(secret)
  if (connection.phase === 'notFound') return <NotFoundPage />
  if (connection.phase === 'waking') return <WakingUpScreen />
  if (connection.phase !== 'ready') return null

  return (
    <main className="board-page">
      <ConnectionBanner status={connection.status} />
      {links && (
        <nav aria-label="Board links">
          <a data-testid="edit-link" href={links.edit}>Edit link</a>{' '}
          <a data-testid="view-link" href={links.view}>View link</a>{' '}
          <a data-testid="owner-link" href={links.owner}>Owner link</a>
        </nav>
      )}
      <BoardCanvas board={connection.board} />
    </main>
  )
}

function BoardCanvas({ board }: { board: BoardModel }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<BoardView | null>(null)

  useEffect(() => {
    // Development only: `?stress=N` fills an empty Board with N rectangles for performance checks.
    const stress = import.meta.env.DEV ? Number(new URLSearchParams(window.location.search).get('stress')) : 0
    if (Number.isInteger(stress) && stress > 0 && board.getShapes().length === 0) {
      board.createShapes(stressRectangles(stress))
    }
  }, [board])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const view = new BoardView(canvas, board)
    setView(view)
    if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
      window.__sketchly = {
        board,
        selectedIds: () => view.selection.list(),
        camera: () => view.getCamera(),
        redrawStats: () => view.redrawStats(),
        resetRedrawStats: () => view.resetRedrawStats(),
        repaintAll: () => view.repaintAll(),
      }
    }
    return () => {
      setView(null)
      view.dispose()
      if (window.__sketchly?.board === board) delete window.__sketchly
    }
  }, [board])

  return (
    <>
      {view && <Toolbar view={view} />}
      {view && <ExportMenu board={board} view={view} />}
      {view && <StylePanel view={view} />}
      {/* The wrapper is the positioning context for the HTML text box over the canvas. */}
      <div style={{ position: 'relative' }}>
        <canvas
          ref={canvasRef}
          data-testid="board-canvas"
          style={{ display: 'block', width: '100%', height: '80vh', touchAction: 'none' }}
        />
      </div>
    </>
  )
}
