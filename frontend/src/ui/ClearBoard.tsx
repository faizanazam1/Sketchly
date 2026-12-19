import { useCallback, useState, useSyncExternalStore } from 'react'
import { BrushCleaning } from 'lucide-react'
import type { BoardModel } from '../board/BoardModel'
import { Modal } from './Modal'

interface ClearBoardProps {
  readonly board: BoardModel
  /** This browser holds the Owner secret: it may also clear everything. */
  readonly isOwner: boolean
  /** The Board is read-only here (locked, over its size limit, or refused). */
  readonly disabled: boolean
}

/**
 * The Clear button. An Editor clears only the Shapes their browser drew, after a confirmation. The Owner
 * chooses between that and clearing the whole Board. Either is one Commit, so Undo brings it all back.
 */
export function ClearBoard({ board, isOwner, disabled }: ClearBoardProps) {
  const [open, setOpen] = useState(false)
  const subscribe = useCallback((onChange: () => void) => board.subscribe(onChange), [board])
  // Counts as one string, so the snapshot is stable between changes.
  const counts = useSyncExternalStore(subscribe, () => `${board.ownShapeIds().length}/${board.getShapes().length}`)
  const [own, total] = counts.split('/').map(Number)
  const nothing = isOwner ? total === 0 : own === 0

  const clear = (ids: readonly string[]) => {
    board.deleteShapes(ids)
    setOpen(false)
  }

  return (
    <>
      <button
        type="button"
        className="tool-button"
        data-testid="clear-board"
        aria-label="Clear board"
        title={isOwner ? 'Clear board' : 'Clear my work'}
        aria-haspopup="dialog"
        disabled={disabled || nothing}
        onClick={() => setOpen(true)}
      >
        <BrushCleaning size={18} strokeWidth={1.75} />
      </button>
      {open && (
        <Modal titleId="clear-board-title" testId="clear-dialog" onClose={() => setOpen(false)}>
          {isOwner ? (
            <>
              <h2 id="clear-board-title">Clear the Board?</h2>
              <p>
                Clear only what you drew in this browser ({shapes(own)}), or everything on the Board for everyone
                ({shapes(total)}).
              </p>
              <p>Either way, Undo (Ctrl+Z) brings it back.</p>
              <div className="modal__actions">
                <button type="button" data-autofocus data-testid="clear-cancel" onClick={() => setOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="button-danger"
                  data-testid="clear-mine"
                  disabled={own === 0}
                  onClick={() => clear(board.ownShapeIds())}
                >
                  Clear my work
                </button>
                <button
                  type="button"
                  className="button-danger button-danger--solid"
                  data-testid="clear-all"
                  onClick={() => clear(board.getShapes().map((shape) => shape.id))}
                >
                  Clear entire Board
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 id="clear-board-title">Clear your work?</h2>
              <p>
                This removes the {shapes(own)} you drew in this browser. What others drew stays. Undo (Ctrl+Z) brings it
                back.
              </p>
              <div className="modal__actions">
                <button type="button" data-autofocus data-testid="clear-cancel" onClick={() => setOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="button-danger button-danger--solid"
                  data-testid="clear-mine"
                  onClick={() => clear(board.ownShapeIds())}
                >
                  Clear my work
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  )
}

function shapes(count: number): string {
  return count === 1 ? '1 shape' : `${count} shapes`
}
