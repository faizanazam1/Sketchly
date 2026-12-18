import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Awareness } from 'y-protocols/awareness'
import { BoardView, type RedrawStats } from '../canvas/BoardView'
import type { CameraState } from '../canvas/Camera'
import type { BoardModel } from '../board/BoardModel'
import { stressRectangles } from '../dev/stress'
import { NameDialog } from '../presence/NameDialog'
import { PeopleList } from '../presence/PeopleList'
import { Presence, type RemotePresence, type Role } from '../presence/Presence'
import { loadIdentity, pickColour, saveIdentity, type Identity } from '../presence/identity'
import { CopyLinks } from '../ui/CopyLinks'
import { ExportMenu } from '../ui/ExportMenu'
import { OwnerLinkDialog } from '../ui/OwnerLinkDialog'
import { OwnerMenu } from '../ui/OwnerMenu'
import { StylePanel } from '../ui/StylePanel'
import { Toolbar } from '../ui/Toolbar'
import ConnectionBanner from '../sync/ConnectionBanner'
import type { RefusalReason } from '../sync/WebsocketProvider'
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
      /** Presence of this tab: the other Participants it sees. */
      presence?: Presence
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

const NO_REMOTES: readonly RemotePresence[] = []

/** Why editing is off, when it is. Other reasons (a Locked Board, an over-size Board) are set here too. */
const VIEWER_READ_ONLY_REASON = "You're viewing this Board — editing is off"
const LOCKED_READ_ONLY_REASON = 'This Board is locked by its Owner'

const REFUSAL_TEXT: Record<RefusalReason, string> = {
  viewer: 'Your change was not saved: you are viewing this Board.',
  locked: 'Your change was not saved: this Board is locked.',
  too_large: 'Your change was not saved: this Board is over its size limit.',
}

function BoardSession({ secret, links }: { secret: string; links?: BoardLinks }) {
  const connection = useBoardConnection(secret)
  const navigate = useNavigate()
  const location = useLocation()
  // The identity is read once from this browser; the first visit asks for a name.
  const [identity, setIdentity] = useState<Identity | null>(() => loadIdentity())
  const [renaming, setRenaming] = useState(false)
  // The Owner link is shown once, right after creation. Keep it here, then drop it from the history
  // entry so that a reload does not show it again.
  const [ownerLink, setOwnerLink] = useState<string | null>(links?.owner ?? null)
  useEffect(() => {
    if (links) navigate(`${location.pathname}${location.hash}`, { replace: true, state: null })
  }, [links, location.pathname, location.hash, navigate])
  if (connection.phase === 'notFound') return <NotFoundPage />
  if (connection.phase === 'waking') return <WakingUpScreen />
  if (connection.phase !== 'ready') return null

  // Locked comes before Viewer: a Viewer of a locked Board is told why nothing can change.
  const readOnlyReason = connection.locked
    ? LOCKED_READ_ONLY_REASON
    : connection.role === 'viewer'
      ? VIEWER_READ_ONLY_REASON
      : null

  const saveName = (name: string) => {
    const next: Identity = { name, colour: identity?.colour ?? pickColour() }
    saveIdentity(next)
    setIdentity(next)
    setRenaming(false)
  }

  return (
    <main className="board-page">
      <ConnectionBanner status={connection.status} />
      {connection.refusal && (
        <p role="alert" data-testid="refusal-notice">
          {REFUSAL_TEXT[connection.refusal]}
        </p>
      )}
      {ownerLink !== null && <OwnerLinkDialog link={ownerLink} onDismiss={() => setOwnerLink(null)} />}
      {connection.locked && <p data-testid="locked-indicator">Locked</p>}
      <CopyLinks secret={secret} session={connection.session} role={connection.role} />
      <OwnerMenu secret={secret} session={connection.session} locked={connection.locked} />
      {identity === null ? (
        <NameDialog title="What should others call you?" submitLabel="Continue" onSubmit={saveName} />
      ) : (
        <BoardCanvas
          board={connection.board}
          awareness={connection.awareness}
          role={connection.role}
          readOnlyReason={readOnlyReason}
          identity={identity}
          onRename={() => setRenaming(true)}
        />
      )}
      {renaming && identity !== null && (
        <NameDialog
          title="Change your name"
          initialName={identity.name}
          submitLabel="Save"
          onSubmit={saveName}
          onCancel={() => setRenaming(false)}
        />
      )}
    </main>
  )
}

interface BoardCanvasProps {
  readonly board: BoardModel
  readonly awareness: Awareness
  readonly role: Role
  /** Why this Participant cannot change the Board, or null when it can. */
  readonly readOnlyReason: string | null
  readonly identity: Identity
  readonly onRename: () => void
}

function BoardCanvas({ board, awareness, role, readOnlyReason, identity, onRename }: BoardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<BoardView | null>(null)
  const [presence, setPresence] = useState<Presence | null>(null)
  const remotes = useSyncExternalStore(
    (onChange) => presence?.subscribe(onChange) ?? (() => undefined),
    () => presence?.remotes() ?? NO_REMOTES,
  )
  // Read the latest identity and role when the Presence is created, without re-creating it on change.
  const initialPresence = useEffectEvent(() => ({ identity, role }))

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
    const started = initialPresence()
    const created = new Presence(awareness, started)
    const view = new BoardView(canvas, board, created)
    setPresence(created)
    setView(view)
    if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
      window.__sketchly = {
        board,
        selectedIds: () => view.selection.list(),
        camera: () => view.getCamera(),
        presence: created,
        redrawStats: () => view.redrawStats(),
        resetRedrawStats: () => view.resetRedrawStats(),
        repaintAll: () => view.repaintAll(),
      }
    }
    return () => {
      setView(null)
      setPresence(null)
      view.dispose()
      created.destroy()
      if (window.__sketchly?.board === board) delete window.__sketchly
    }
  }, [board, awareness])

  useEffect(() => {
    presence?.setIdentity(identity)
  }, [presence, identity])

  useEffect(() => {
    presence?.setRole(role)
  }, [presence, role])

  useEffect(() => {
    view?.setReadOnlyReason(readOnlyReason)
  }, [view, readOnlyReason])

  return (
    <>
      {readOnlyReason && (
        <p role="status" data-testid="read-only-reason">
          {readOnlyReason}
        </p>
      )}
      {view && <Toolbar view={view} />}
      {view && <ExportMenu board={board} view={view} />}
      {view && <StylePanel view={view} />}
      <div className="board-canvas-area" style={{ position: 'relative' }}>
        <canvas
          ref={canvasRef}
          data-testid="board-canvas"
          style={{ display: 'block', width: '100%', height: '80vh', touchAction: 'none' }}
        />
        <PeopleList self={identity} selfRole={role} remotes={remotes} onRename={onRename} />
      </div>
    </>
  )
}
