import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import type { Awareness } from 'y-protocols/awareness'
import { BoardView } from '../canvas/BoardView'
import type { BoardModel } from '../board/BoardModel'
import { NameDialog } from '../presence/NameDialog'
import { PeopleList } from '../presence/PeopleList'
import { Presence, type RemotePresence, type Role } from '../presence/Presence'
import { loadIdentity, pickColour, saveIdentity, type Identity } from '../presence/identity'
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
    __sketchly?: { board: BoardModel; selectedIds: () => string[]; presence?: Presence }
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

function BoardSession({ secret, links }: { secret: string; links?: BoardLinks }) {
  const connection = useBoardConnection(secret)
  // The identity is read once from this browser; the first visit asks for a name.
  const [identity, setIdentity] = useState<Identity | null>(() => loadIdentity())
  const [renaming, setRenaming] = useState(false)
  if (connection.phase === 'notFound') return <NotFoundPage />
  if (connection.phase === 'waking') return <WakingUpScreen />
  if (connection.phase !== 'ready') return null

  const saveName = (name: string) => {
    const next: Identity = { name, colour: identity?.colour ?? pickColour() }
    saveIdentity(next)
    setIdentity(next)
    setRenaming(false)
  }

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
      {identity === null ? (
        <NameDialog title="What should others call you?" submitLabel="Continue" onSubmit={saveName} />
      ) : (
        <BoardCanvas
          board={connection.board}
          awareness={connection.awareness}
          role={connection.session?.role ?? 'editor'}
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
  readonly identity: Identity
  readonly onRename: () => void
}

function BoardCanvas({ board, awareness, role, identity, onRename }: BoardCanvasProps) {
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
    const canvas = canvasRef.current
    if (!canvas) return
    const started = initialPresence()
    const created = new Presence(awareness, started)
    const view = new BoardView(canvas, board, created)
    setPresence(created)
    setView(view)
    if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
      window.__sketchly = { board, selectedIds: () => view.selection.list(), presence: created }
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

  return (
    <>
      {view && <Toolbar view={view} />}
      {view && <StylePanel view={view} />}
      <div className="board-canvas-area">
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
