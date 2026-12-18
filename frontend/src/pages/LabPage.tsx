import { useEffect, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  LabController,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  type LabSettings,
  type LabSnapshot,
} from '../lab/LabController'
import { ParticipantPanel } from '../lab/ParticipantPanel'
import '../lab/lab.css'

const DEFAULT_SEED = 42
/** Longest real-time step, in ms, so a backgrounded tab does not deliver a burst of messages on return. */
const MAX_FRAME_MS = 250
const MESSAGE_LABELS = {
  update: 'Commit',
  step1: 'Sync request (state vector)',
  step2: 'Sync reply (missing Commits)',
} as const

/**
 * The Conflict lab: 2 to 5 simulated Participants, each a Board copy with the real canvas and
 * tools, joined by the simulated network. Needs no Board and no server.
 */
export default function LabPage() {
  const [lab, setLab] = useState(() => new LabController({ participantCount: 3, seed: DEFAULT_SEED }))
  const [revision, setRevision] = useState(0)
  const [focusedId, setFocusedId] = useState('p1')
  const [paused, setPaused] = useState(false)
  const [note, setNote] = useState('')
  const snapshot = useSyncExternalStore(lab.subscribe, lab.snapshot)

  useEffect(() => {
    if (paused) return
    let frame = 0
    // The first frame has no earlier frame to measure from, so it advances nothing.
    let last: number | null = null
    const loop = (now: number) => {
      if (last !== null) lab.tick(Math.round(Math.min(Math.max(0, now - last), MAX_FRAME_MS)))
      last = now
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [lab, paused])

  function restart(participantCount: number, seed: number) {
    lab.dispose()
    setLab(new LabController({ participantCount, seed, settings: lab.snapshot().settings }))
    setRevision((value) => value + 1)
    setFocusedId('p1')
    setNote('')
  }

  return (
    <main className="lab-page">
      <header className="lab-page__header">
        <div className="lab-page__intro">
          <div className="lab-page__title">
            <h1>Conflict lab</h1>
            <span className="lab-count" data-testid="participant-count">
              {lab.participantCount} Participants
            </span>
          </div>
          <p>Each Participant holds its own copy of the Board, joined by a simulated network with no server.</p>
          <p className="lab-page__hint">
            Keyboard shortcuts act on the focused Participant (outlined). Click a panel to focus it.{' '}
            <Link to="/">Back to home</Link>
          </p>
        </div>
        <div className="lab-actions" role="group" aria-label="Lab actions">
          <button
            type="button"
            onClick={() => {
              const kinds = lab.randomEdits(12)
              setNote(`Made ${kinds.length} random edits across the Participants.`)
            }}
          >
            Random edits
          </button>
          <button type="button" className="button-primary" onClick={() => lab.settle()}>
            Settle
          </button>
          <button type="button" aria-pressed={paused} onClick={() => setPaused((value) => !value)}>
            {paused ? 'Resume network' : 'Pause network'}
          </button>
        </div>
      </header>

      <div className="lab-page__top">
        <section className="lab-card lab-setup" aria-label="Lab setup and network">
          <h2>Setup and network</h2>
          <SetupControls lab={lab} seed={lab.seed} onRestart={restart} />
          <NetworkControls lab={lab} settings={snapshot.settings} />
          <p className="lab-page__meta" aria-live="polite" data-testid="lab-note">
            {note}
          </p>
          {snapshot.offlineNames.length > 0 && (
            <p className="lab-page__warning" data-testid="settle-hint">
              {snapshot.offlineNames.join(', ')} {snapshot.offlineNames.length === 1 ? 'is' : 'are'} disconnected.
              Settle delivers what is queued and resyncs connected Participants, but it does not reconnect anyone, so
              their Commits stay on their own copy until they reconnect.
            </p>
          )}
        </section>

        <ConvergenceIndicator snapshot={snapshot} />
      </div>

      <div className="participant-grid" data-testid="participants">
        {snapshot.participants.map((participant) => (
          <ParticipantPanel
            key={`${revision}-${participant.id}`}
            participant={participant}
            focused={focusedId === participant.id}
            onFocus={() => setFocusedId(participant.id)}
            onToggleOnline={() => lab.setOnline(participant.id, !participant.online)}
          />
        ))}
      </div>

      <QueuePanel snapshot={snapshot} />
    </main>
  )
}

function SetupControls({
  lab,
  seed,
  onRestart,
}: {
  lab: LabController
  seed: number
  onRestart: (participantCount: number, seed: number) => void
}) {
  const [seedDraft, setSeedDraft] = useState(String(seed))
  const parsedSeed = Number(seedDraft)
  const seedValid = seedDraft.trim() !== '' && Number.isSafeInteger(parsedSeed)
  return (
    <div className="lab-fields">
      <label className="lab-field">
        <span>Participants</span>
        <select
          aria-label="Participants"
          value={lab.participantCount}
          onChange={(event) => onRestart(Number(event.target.value), seed)}
        >
          {Array.from({ length: MAX_PARTICIPANTS - MIN_PARTICIPANTS + 1 }, (_, i) => MIN_PARTICIPANTS + i).map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </label>
      <label className="lab-field">
        <span>Seed</span>
        <input
          type="number"
          aria-label="Seed"
          value={seedDraft}
          onChange={(event) => setSeedDraft(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="lab-fields__restart"
        disabled={!seedValid}
        onClick={() => onRestart(lab.participantCount, parsedSeed)}
      >
        Restart with seed
      </button>
    </div>
  )
}

function NetworkControls({ lab, settings }: { lab: LabController; settings: LabSettings }) {
  const update = (patch: Partial<LabSettings>) => lab.setSettings(patch)
  const numberFrom = (value: string) => {
    const parsed = Number(value)
    return value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null
  }
  const dropPercent = Math.round(settings.dropRate * 100)
  const duplicatePercent = Math.round(settings.duplicateRate * 100)
  return (
    <div className="lab-network" role="group" aria-label="Network">
      <label className="lab-field">
        <span>Min delay (ms)</span>
        <input
          type="number"
          aria-label="Min delay"
          min={0}
          value={settings.minDelayMs}
          onChange={(event) => {
            const value = numberFrom(event.target.value)
            if (value !== null) update({ minDelayMs: value })
          }}
        />
      </label>
      <label className="lab-field">
        <span>Max delay (ms)</span>
        <input
          type="number"
          aria-label="Max delay"
          min={0}
          value={settings.maxDelayMs}
          onChange={(event) => {
            const value = numberFrom(event.target.value)
            if (value !== null) update({ maxDelayMs: value })
          }}
        />
      </label>
      <label className="lab-range">
        <span className="lab-range__head">
          <span>Dropped messages</span>
          <output>{dropPercent}%</output>
        </span>
        <input
          type="range"
          aria-label="Drop rate"
          min={0}
          max={90}
          value={dropPercent}
          onChange={(event) => update({ dropRate: Number(event.target.value) / 100 })}
        />
      </label>
      <label className="lab-range">
        <span className="lab-range__head">
          <span>Duplicated messages</span>
          <output>{duplicatePercent}%</output>
        </span>
        <input
          type="range"
          aria-label="Duplicate rate"
          min={0}
          max={50}
          value={duplicatePercent}
          onChange={(event) => update({ duplicateRate: Number(event.target.value) / 100 })}
        />
      </label>
      <label className="lab-check">
        <input
          type="checkbox"
          aria-label="Reorder messages"
          checked={settings.reorder}
          onChange={(event) => update({ reorder: event.target.checked })}
        />
        Messages may overtake each other
      </label>
    </div>
  )
}

function ConvergenceIndicator({ snapshot }: { snapshot: LabSnapshot }) {
  const converged = snapshot.converged
  return (
    <section className="lab-card convergence" data-testid="convergence" data-converged={converged}>
      <div className="convergence__head">
        <h2>Convergence</h2>
        <span className="convergence__verdict" data-testid="convergence-verdict" data-converged={converged}>
          {converged ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />}
          {converged ? 'All copies identical' : 'Copies differ'}
        </span>
      </div>
      <ul className="convergence__copies">
        {snapshot.participants.map((participant) => (
          <li key={participant.id} data-testid="copy-row">
            <span className="convergence__name">{participant.name}</span>
            <code data-testid="copy-fingerprint">{participant.fingerprint}</code>
            <span className="convergence__shapes" data-testid="copy-shapes">
              {participant.shapeCount} Shapes
            </span>
          </li>
        ))}
      </ul>
      <p className="lab-page__meta convergence__time">
        Simulated time: <span data-testid="sim-time">{snapshot.now}</span> ms
      </p>
    </section>
  )
}

function QueuePanel({ snapshot }: { snapshot: LabSnapshot }) {
  const names = new Map(snapshot.participants.map((participant) => [participant.id, participant.name]))
  const name = (id: string) => names.get(id) ?? id
  return (
    <section className="lab-card" aria-label="Queued messages">
      <h2 className="queue__head">
        In flight
        <span className="lab-count" data-testid="queue-count">
          {snapshot.queue.length}
        </span>
      </h2>
      {snapshot.queue.length === 0 ? (
        <p className="lab-page__meta queue__empty">Nothing in flight</p>
      ) : (
        <ul className="queue" data-testid="queue">
          {snapshot.queue.map((message) => {
            const label =
              message.kind === 'update' ? MESSAGE_LABELS.update : message.phase === 'step2' ? MESSAGE_LABELS.step2 : MESSAGE_LABELS.step1
            return (
              <li key={message.id} data-testid="queue-item">
                <span className="queue__route">
                  {name(message.from)} to {name(message.to)}
                </span>
                <span>{label}</span>
                <span className="queue__num">{message.size} bytes</span>
                <span className="queue__num">delivers in {Math.max(0, message.deliverAt - snapshot.now)} ms</span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
