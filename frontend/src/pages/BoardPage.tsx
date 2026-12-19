import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Brand } from '../ui/Brand'
import type { Awareness } from 'y-protocols/awareness'
import { BoardView, type RedrawStats } from '../canvas/BoardView'
import type { CameraState } from '../canvas/Camera'
import type { BoardModel } from '../board/BoardModel'
import { stressRectangles } from '../dev/stress'
import { NameDialog } from '../presence/NameDialog'
import { PeopleList } from '../presence/PeopleList'
import { Presence, type RemotePresence, type Role } from '../presence/Presence'
import { browserId, loadIdentity, pickColour, saveIdentity, type Identity } from '../presence/identity'
import { CopyLinks } from '../ui/CopyLinks'
import { ExportMenu } from '../ui/ExportMenu'
import { OwnerLinkDialog } from '../ui/OwnerLinkDialog'
import { OwnerMenu, type LinkReplacement } from '../ui/OwnerMenu'
import { StylePanel } from '../ui/StylePanel'
import { Toolbar } from '../ui/Toolbar'
import ConnectionBanner from '../sync/ConnectionBanner'
import { disconnectMessage } from '../sync/disconnect'
import { useBoardConnection } from '../sync/useBoardConnection'
import { MyVersionDownloads, RefusedNotice } from '../ui/MyVersion'
import { Notice } from '../ui/Notice'
import { ThemeToggle } from '../ui/ThemeToggle'
import { ClearBoard } from '../ui/ClearBoard'
import { useOwnerSecret } from '../ui/useOwnerSecret'
import { removeParticipant } from '../api'
import BoardFullScreen from './BoardFullScreen'
import './boardChrome.css'
import NotFoundPage from './NotFoundPage'
import { REFUSED_READ_ONLY_REASON, readOnlyReasonFor } from './readOnlyReason'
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
  const navigate = useNavigate()
  const secret = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash
  const links = (location.state as { links?: BoardLinks } | null)?.links
  // The last link the Owner replaced. It lives here, outside the session, so it survives the page
  // moving to the new link when this tab was using the replaced one.
  const [replacement, setReplacement] = useState<LinkReplacement | null>(null)
  if (secret.length === 0) return <NotFoundPage />
  const onLinkReplaced = (change: LinkReplacement) => {
    setReplacement(change)
    if (change.ownTabAffected) {
      navigate({ pathname: location.pathname, hash: `#${change.secret}` }, { replace: true })
    }
  }
  return (
    <BoardSession
      key={secret}
      secret={secret}
      links={links}
      replacement={replacement}
      onLinkReplaced={onLinkReplaced}
    />
  )
}

const NO_REMOTES: readonly RemotePresence[] = []

interface BoardSessionProps {
  readonly secret: string
  readonly links?: BoardLinks
  readonly replacement: LinkReplacement | null
  readonly onLinkReplaced: (change: LinkReplacement) => void
}

/** Read-only reason while this tab is disconnected: its edits would not reach the Board. */
const DISCONNECTED_READ_ONLY_REASON = 'This tab is disconnected, so changes are not saved to the Board'

function BoardSession({ secret, links, replacement, onLinkReplaced }: BoardSessionProps) {
  const connection = useBoardConnection(secret)
  const navigate = useNavigate()
  const location = useLocation()
  // The identity is read once from this browser; the first visit asks for a name.
  const [identity, setIdentity] = useState<Identity | null>(() => loadIdentity())
  const [renaming, setRenaming] = useState(false)
  // The Owner link is shown once, right after creation. Keep it here, then drop it from the history
  // entry so that a reload does not show it again.
  const [ownerLink, setOwnerLink] = useState<string | null>(links?.owner ?? null)
  // Set when this Owner deletes the Board from this tab.
  const [deleted, setDeleted] = useState(false)
  // Whether this browser holds the Owner secret (also when it opened the Board through another link).
  const ownerSecret = useOwnerSecret(secret, connection.phase === 'ready' ? connection.session : null)
  useEffect(() => {
    if (links) navigate(`${location.pathname}${location.hash}`, { replace: true, state: null })
  }, [links, location.pathname, location.hash, navigate])
  if (deleted) return <NotFoundPage />
  if (connection.phase === 'notFound') {
    return <NotFoundPage explanation={connection.reason ? disconnectMessage(connection.reason) : undefined} />
  }
  if (connection.phase === 'full') return <BoardFullScreen />
  if (connection.phase === 'waking') return <WakingUpScreen />
  if (connection.phase !== 'ready') return null

  // A refused tab stays read-only until its changes are discarded, even if the Owner unlocks the Board:
  // anything drawn there now would be lost the same way.
  const readOnlyReason = connection.disconnect
    ? DISCONNECTED_READ_ONLY_REASON
    : connection.refusal
      ? REFUSED_READ_ONLY_REASON
      : readOnlyReasonFor(connection.role, connection.overLimit, connection.locked)

  const saveName = (name: string) => {
    const next: Identity = { name, colour: identity?.colour ?? pickColour() }
    saveIdentity(next)
    setIdentity(next)
    setRenaming(false)
  }

  const notices = (
    <>
      {connection.refusal && (
        <RefusedNotice
          reason={connection.refusal}
          board={connection.board}
          onDiscard={connection.discardLocalChanges}
        />
      )}
      {connection.disconnect && (
        <Notice
          role="alert"
          variant="warning"
          actions={<MyVersionDownloads board={connection.board} />}
        >
          <span data-testid="disconnect-notice">{disconnectMessage(connection.disconnect)}</span>
        </Notice>
      )}
      {connection.locked && (
        <Notice variant="info" icon={Lock} data-testid="locked-indicator">
          Locked
        </Notice>
      )}
    </>
  )

  return (
    <main className="board-page">
      {/*
        The header has a fixed height: what appears in it after connect (the status, the Copy links, the Owner
        menu) never moves the canvas. The Owner menu opens as a panel over the canvas instead.
      */}
      <header className="board-header" data-testid="board-bar">
        <Link to="/" className="board-header__home" aria-label="Sketchly home">
          <Brand />
        </Link>
        {connection.disconnect === null && connection.refusal === null && (
          <ConnectionBanner status={connection.status} />
        )}
        <div className="board-header__actions">
          <CopyLinks
            secret={secret}
            session={connection.session}
            role={connection.role}
            revision={replacement?.secret ?? null}
          />
          <OwnerMenu
            secret={secret}
            session={connection.session}
            locked={connection.locked}
            replacement={replacement}
            onLinkReplaced={onLinkReplaced}
            onDeleted={() => setDeleted(true)}
          />
          <ThemeToggle />
        </div>
      </header>
      {ownerLink !== null && <OwnerLinkDialog link={ownerLink} onDismiss={() => setOwnerLink(null)} />}
      {identity === null ? (
        <NameDialog title="What should others call you?" submitLabel="Continue" onSubmit={saveName} />
      ) : (
        <BoardCanvas
          board={connection.board}
          awareness={connection.awareness}
          role={connection.role}
          readOnlyReason={readOnlyReason}
          ownerSecret={ownerSecret}
          notices={notices}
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
  /** The Owner secret, when this browser holds it: enables clearing the whole Board and removing people. */
  readonly ownerSecret: string | null
  /** Messages shown over the top of the canvas. They never take up room in the page layout. */
  readonly notices: ReactNode
  readonly identity: Identity
  readonly onRename: () => void
}

function BoardCanvas({
  board,
  awareness,
  role,
  readOnlyReason,
  ownerSecret,
  notices,
  identity,
  onRename,
}: BoardCanvasProps) {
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

  // A layout effect: the toolbar and the view appear in the same frame as the canvas, never a frame later.
  useLayoutEffect(() => {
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
      {/*
        The Board is a card that fills the rest of the page. Everything over it floats: the tool dock at the
        bottom centre, the style controls just above the dock (only while something is selected), the notices
        at the top centre and the People card at the bottom right. None of them changes the canvas's size.
      */}
      <div className="board-canvas-area">
        <canvas
          ref={canvasRef}
          data-testid="board-canvas"
          className="board-canvas"
        />
        {view && (
          <div className="board-style">
            <StylePanel view={view} />
          </div>
        )}
        <div className="board-dock">
          {view && (
            <Toolbar view={view}>
              {role === 'editor' && (
                <ClearBoard board={board} isOwner={ownerSecret !== null} disabled={readOnlyReason !== null} />
              )}
              <span className="tool-bar__divider" aria-hidden="true" />
              <ExportMenu board={board} view={view} />
            </Toolbar>
          )}
        </div>
        <div className="board-notices">
          {readOnlyReason && (
            <Notice role="status" variant="info" data-testid="read-only-reason">
              {readOnlyReason}
            </Notice>
          )}
          {notices}
        </div>
        <PeopleList
          self={identity}
          selfRole={role}
          remotes={remotes}
          onRename={onRename}
          onRemove={ownerSecret === null ? undefined : (remote) => removeRemote(ownerSecret, remote)}
        />
      </div>
    </>
  )
}

/** Remove one remote Participant as the Owner; resolves to the message for the People panel. */
async function removeRemote(ownerSecret: string, remote: RemotePresence): Promise<string> {
  try {
    const keptOut = await removeParticipant(ownerSecret, remote.clientId, browserId())
    return keptOut ? `${remote.name} was removed` : `${remote.name} was disconnected`
  } catch {
    throw new Error(`Could not remove ${remote.name}. They may have left, or it is your own tab.`)
  }
}
