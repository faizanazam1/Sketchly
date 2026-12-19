import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createBoard, CreateBoardError } from '../api'
import { waitForServer } from '../health'
import * as localCopy from '../sync/localCopy'
import { Notice } from '../ui/Notice'
import { Plus } from 'lucide-react'
import { Brand } from '../ui/Brand'
import { ServerLoading } from '../ui/ServerLoading'
import { ThemeToggle } from '../ui/ThemeToggle'
import './HomePage.css'

/** A server that answers within this shows the page straight away, with no loading screen in between. */
const LOADING_SCREEN_AFTER_MS = 350

type ServerState = 'checking' | 'slow' | 'ready'

export default function HomePage() {
  const navigate = useNavigate()
  const [server, setServer] = useState<ServerState>('checking')
  const [error, setError] = useState<{ text: string; storageFull: boolean } | null>(null)
  const [creating, setCreating] = useState(false)

  // Creating a Board needs the server, so the page waits for it. A free-tier server that has been idle takes
  // about half a minute to wake; then the full-page loading screen shows instead of the page.
  useEffect(() => {
    const abort = new AbortController()
    const slow = setTimeout(() => setServer((state) => (state === 'checking' ? 'slow' : state)), LOADING_SCREEN_AFTER_MS)
    waitForServer({ signal: abort.signal }).then((ready) => {
      if (ready) setServer('ready')
    })
    return () => {
      clearTimeout(slow)
      abort.abort()
    }
  }, [])

  async function handleCreate() {
    setCreating(true)
    setError(null)
    try {
      const board = await createBoard()
      await localCopy.recordLinkSecrets({
        editSecret: board.editSecret,
        viewSecret: board.viewSecret,
        ownerSecret: board.ownerSecret,
      })
      const origin = window.location.origin
      const links = {
        edit: `${origin}/board#${board.editSecret}`,
        view: `${origin}/board#${board.viewSecret}`,
        owner: `${origin}/board#${board.ownerSecret}`,
      }
      navigate(`/board#${board.editSecret}`, { state: { links } })
    } catch (caught) {
      setError({
        text: caught instanceof Error ? caught.message : 'Creating the Board failed',
        storageFull: caught instanceof CreateBoardError && caught.reason === 'storage_full',
      })
      setCreating(false)
    }
  }

  if (server === 'checking') return <main className="home" aria-busy="true" />
  if (server === 'slow') {
    return (
      <ServerLoading testId="server-loading" waitingFor="Sketchly">
        <Link to="/lab">Try the Conflict lab meanwhile</Link>
      </ServerLoading>
    )
  }

  return (
    <main className="home">
      <ThemeToggle className="home__theme" />
      <div className="home__hero">
        <h1 className="home__title">
          <Brand size="large" />
        </h1>
        <p className="home__lede">A shared whiteboard. Draw together in real time, even offline.</p>
        <div className="home__actions">
          <button type="button" className="button-primary home__create" onClick={handleCreate} disabled={creating}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" />
            Create Board
          </button>
          <Link to="/lab" className="home__secondary">
            Conflict lab
          </Link>
        </div>
        {error && (
          <Notice variant="danger" role="alert" data-testid="create-error" data-storage-full={error.storageFull}>
            {error.text}
          </Notice>
        )}
        <p className="home__lab">
          The Conflict lab shows simulated Participants on a simulated network, no Board or server needed.
        </p>
      </div>
    </main>
  )
}
