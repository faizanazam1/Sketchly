import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createBoard } from '../api'
import { apiBaseUrl } from '../config'
import { fetchHealth, type HealthStatus } from '../health'
import * as localCopy from '../sync/localCopy'

const STATUS_TEXT: Record<HealthStatus, string> = {
  checking: 'Checking backend...',
  ok: 'Backend healthy',
  unreachable: 'Backend unreachable',
}

export default function HomePage() {
  const navigate = useNavigate()
  const [health, setHealth] = useState<HealthStatus>('checking')
  const [error, setError] = useState<string | null>(null)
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
      setError(caught instanceof Error ? caught.message : 'Creating the Board failed')
      setCreating(false)
    }
  }

  return (
    <main>
      <h1>Sketchly</h1>
      <p data-testid="backend-status" data-status={health}>
        {STATUS_TEXT[health]}
      </p>
      <button type="button" onClick={handleCreate} disabled={creating}>
        Create Board
      </button>
      {error && <p role="alert">{error}</p>}
      <p>
        <Link to="/lab">Conflict lab</Link>: simulated Participants and a simulated network, no Board or server needed.
      </p>
    </main>
  )
}
