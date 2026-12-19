import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createBoard, CreateBoardError } from '../api'
import { apiBaseUrl } from '../config'
import { fetchHealth, type HealthStatus } from '../health'
import * as localCopy from '../sync/localCopy'
import { Notice } from '../ui/Notice'
import { Plus } from 'lucide-react'
import { Brand } from '../ui/Brand'
import './HomePage.css'

const STATUS_TEXT: Record<HealthStatus, string> = {
  checking: 'Checking backend...',
  ok: 'Backend healthy',
  unreachable: 'Backend unreachable',
}

export default function HomePage() {
  const navigate = useNavigate()
  const [health, setHealth] = useState<HealthStatus>('checking')
  const [error, setError] = useState<{ text: string; storageFull: boolean } | null>(null)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchHealth(apiBaseUrl()).then((status) => {
      if (!cancelled) setHealth(status)
    })
    return () => {
      cancelled = true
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

  return (
    <main className="home">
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
      <p className="home__status" data-testid="backend-status" data-status={health}>
        <span className={`home__dot home__dot--${health}`} aria-hidden="true" />
        {STATUS_TEXT[health]}
      </p>
    </main>
  )
}
