import { useEffect, useRef, useState } from 'react'
import type { BoardModel } from '../board/BoardModel'
import { BoardView } from '../canvas/BoardView'
import { Toolbar } from '../ui/Toolbar'
import type { Participant } from './LabController'

interface ParticipantPanelProps {
  readonly participant: Participant
  /** The focused panel is the only one whose keyboard shortcuts run. */
  readonly focused: boolean
  readonly onFocus: () => void
  readonly onToggleOnline: () => void
}

/** One Participant: its own toolbar and canvas over its own Board copy, plus connection control. */
export function ParticipantPanel({ participant, focused, onFocus, onToggleOnline }: ParticipantPanelProps) {
  const { online } = participant
  return (
    <section
      className="participant-panel"
      data-testid={`participant-${participant.id}`}
      data-focused={focused}
      data-online={online}
      aria-label={participant.name}
      onPointerDownCapture={onFocus}
      onFocusCapture={onFocus}
    >
      <header className="participant-panel__header">
        <h2>{participant.name}</h2>
        <span className="participant-panel__status" data-testid="participant-status">
          <span className="participant-panel__dot" aria-hidden="true" />
          {online ? 'Online' : 'Disconnected'}
        </span>
        <button type="button" className="button-ghost participant-panel__toggle" data-testid="online-toggle" onClick={onToggleOnline}>
          {online ? 'Disconnect' : 'Reconnect'}
        </button>
      </header>
      <BoardCopy model={participant.model} keyboard={focused} />
      <footer className="participant-panel__footer">
        <span>Shapes</span>
        <span className="participant-panel__count" data-testid="shape-count">
          {participant.shapeCount}
        </span>
      </footer>
    </section>
  )
}

function BoardCopy({ model, keyboard }: { model: BoardModel; keyboard: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<BoardView | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const created = new BoardView(canvas, model)
    setView(created)
    return () => {
      setView(null)
      created.dispose()
    }
  }, [model])

  return (
    <div className="participant-panel__board">
      {view && <Toolbar view={view} keyboard={keyboard} />}
      <canvas ref={canvasRef} className="participant-panel__canvas" aria-label="Board copy" />
    </div>
  )
}
