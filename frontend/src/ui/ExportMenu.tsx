import { useState, useSyncExternalStore } from 'react'
import type { BoardModel } from '../board/BoardModel'
import type { BoardView } from '../canvas/BoardView'
import { downloadBlob, exportBoard, exportFileName, type ExportFormat } from '../export/exportBoard'

interface ExportMenuProps {
  readonly board: BoardModel
  readonly view: BoardView
}

/**
 * Export the selection, or the whole Board when nothing is selected, as PNG or SVG. It is shown to
 * every Participant, Viewers and Locked Boards included: export only reads the Board.
 */
export function ExportMenu({ board, view }: ExportMenuProps) {
  const shapeCount = useSyncExternalStore(
    (listener) => board.subscribe(listener),
    () => board.getShapes().length,
  )
  const selectedCount = useSyncExternalStore(view.subscribe, view.getState).selectedCount
  const [format, setFormat] = useState<ExportFormat>('png')
  const [background, setBackground] = useState(true)
  const [scale, setScale] = useState<1 | 2>(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const empty = shapeCount === 0
  const scope = selectedCount > 0 ? 'selection' : 'Board'

  async function download() {
    setBusy(true)
    setError(null)
    try {
      const shapeIds = view.selection.list()
      const blob = await exportBoard(board, { format, background, scale, shapeIds })
      downloadBlob(blob, exportFileName(format, shapeIds.length > 0))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Export failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="group"
      aria-label="Export"
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '8px 0' }}
    >
      <label>
        Format{' '}
        <select data-testid="export-format" value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
          <option value="png">PNG</option>
          <option value="svg">SVG</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          data-testid="export-background"
          checked={background}
          onChange={(event) => setBackground(event.target.checked)}
        />{' '}
        Background
      </label>
      <label>
        Scale{' '}
        <select
          data-testid="export-scale"
          value={scale}
          disabled={format !== 'png'}
          onChange={(event) => setScale(Number(event.target.value) === 2 ? 2 : 1)}
        >
          <option value={1}>1×</option>
          <option value={2}>2×</option>
        </select>
      </label>
      <button type="button" data-testid="export-download" disabled={empty || busy} onClick={() => void download()}>
        {busy ? 'Exporting…' : `Export ${scope}`}
      </button>
      {empty && (
        <span data-testid="export-hint">Draw something on the Board to export it.</span>
      )}
      {error && (
        <span role="alert" data-testid="export-error">
          {error}
        </span>
      )}
    </div>
  )
}
