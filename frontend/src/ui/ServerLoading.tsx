import { type ReactNode, useEffect, useState } from 'react'
import { Brand } from './Brand'
import './ServerLoading.css'

interface ServerLoadingProps {
  /** Test ID of the screen's status line. */
  readonly testId: string
  /** What is waiting on the server, such as "your Board". */
  readonly waitingFor: string
  /** Shown under the message, such as a link back. */
  readonly children?: ReactNode
}

/** The server usually answers in well under a second; past this it is likely waking up (a cold start). */
const WAKING_AFTER_MS = 2500
/** A cold start takes about 30 s. Past this, say it is taking longer than usual. */
const SLOW_AFTER_MS = 45_000

/**
 * The full-page screen shown while the server is not answering yet: a doodle drawing itself on the dot
 * grid, a short message and a progress line. The message moves from "connecting" to "waking up" (the free
 * server sleeps when idle and takes about half a minute to start) to "taking longer than usual". The
 * progress line is an estimate from elapsed time, not a measurement: it eases toward the end and never
 * completes on its own.
 */
export function ServerLoading({ testId, waitingFor, children }: ServerLoadingProps) {
  const elapsed = useElapsed()
  const stage = elapsed < WAKING_AFTER_MS ? 'connecting' : elapsed < SLOW_AFTER_MS ? 'waking' : 'slow'
  const progress = 1 - Math.exp(-elapsed / 14_000)

  return (
    <main className="server-loading">
      <div className="server-loading__column">
        <Brand size="large" />
        <Doodle />
        <div className="server-loading__text">
          <p role="status" data-testid={testId} data-stage={stage} className="server-loading__title">
            {stage === 'connecting' ? 'Connecting…' : stage === 'waking' ? 'Waking up the server…' : 'Still waking up…'}
          </p>
          <p className="server-loading__detail">
            {stage === 'connecting'
              ? `Getting ${waitingFor} ready.`
              : stage === 'waking'
                ? `The server naps when nobody is drawing. It is up again in about half a minute, then ${waitingFor} opens by itself.`
                : `This is taking longer than usual. ${capitalize(waitingFor)} opens as soon as the server answers; you can keep this page open.`}
          </p>
        </div>
        <div className="server-loading__track" aria-hidden="true">
          <div className="server-loading__bar" style={{ transform: `scaleX(${0.04 + progress * 0.9})` }} />
        </div>
        {children && <div className="server-loading__actions">{children}</div>}
      </div>
    </main>
  )
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Milliseconds since mount, updated a few times a second. */
function useElapsed(): number {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => setElapsed(performance.now() - start), 250)
    return () => clearInterval(timer)
  }, [])
  return elapsed
}

/**
 * A rectangle, an ellipse and an arrow between them, drawn one after another like a sketch, then faded out
 * and drawn again. With reduced motion it is shown finished and still.
 */
function Doodle() {
  return (
    <svg className="doodle" viewBox="0 0 240 120" width="240" height="120" aria-hidden="true">
      <rect className="doodle__stroke doodle__stroke--1" x="14" y="30" width="72" height="56" rx="10" pathLength={1} />
      <ellipse className="doodle__stroke doodle__stroke--2" cx="190" cy="58" rx="38" ry="30" pathLength={1} />
      <path className="doodle__stroke doodle__stroke--3" d="M92 58 C 112 40, 130 40, 146 56" pathLength={1} />
      <path className="doodle__stroke doodle__stroke--4" d="M134 52 L 147 57 L 140 69" pathLength={1} />
      <path
        className="doodle__stroke doodle__stroke--5"
        d="M30 102 q 10 -8 20 0 t 20 0 t 20 0"
        pathLength={1}
      />
    </svg>
  )
}
