import { useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { apiBaseUrl } from './config'
import { fetchHealth, type HealthStatus } from './health'

const STATUS_TEXT: Record<HealthStatus, string> = {
  checking: 'Checking backend...',
  ok: 'Backend healthy',
  unreachable: 'Backend unreachable',
}

function Home() {
  const [health, setHealth] = useState<HealthStatus>('checking')

  useEffect(() => {
    let cancelled = false
    fetchHealth(apiBaseUrl()).then((status) => {
      if (!cancelled) setHealth(status)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main>
      <h1>Sketchly</h1>
      <p data-testid="backend-status" data-status={health}>
        {STATUS_TEXT[health]}
      </p>
    </main>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </BrowserRouter>
  )
}
