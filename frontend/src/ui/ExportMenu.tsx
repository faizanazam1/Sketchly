import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Download } from 'lucide-react'
import type { BoardModel } from '../board/BoardModel'
import type { BoardView } from '../canvas/BoardView'
import { downloadBlob, exportBoard, exportFileName, type ExportFormat } from '../export/exportBoard'
import { resolvedTheme, type Theme } from '../theme'
import './ExportMenu.css'

interface ExportMenuProps {
  readonly board: BoardModel
  readonly view: BoardView
}

/**
 * Export the selection, or the whole Board when nothing is selected, as PNG or SVG. It is shown to
 * every Participant, Viewers and Locked Boards included: export only reads the Board. The options sit
 * in a popover that opens from the Export button and closes on Escape or a click outside it.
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
  // Starts as the theme on screen each time the menu opens; the file can use either.
  const [theme, setTheme] = useState<Theme>(resolvedTheme)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Placed from the button when it opens: below it when there is room (the lab), else above it (the dock).
  const [popover, setPopover] = useState<{ top?: number; bottom?: number; right: number } | null>(null)
  const popoverId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const open = popover !== null

  // While open: Escape closes and returns focus to the button; a click outside closes; a resize closes
  // (the popover is placed from the button's position when it opens).
  useEffect(() => {
    if (!open) return
    const close = (returnFocus: boolean) => {
      setPopover(null)
      if (returnFocus) toggleRef.current?.focus()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close(true)
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (toggleRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      close(false)
    }
    const onResize = () => close(false)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  const toggle = () => {
    if (open) {
      setPopover(null)
      return
    }
    const rect = toggleRef.current?.getBoundingClientRect()
    if (!rect) return
    // Right-aligned with the button, under it if there is room and above it otherwise. The popover is fixed
    // to the viewport, so the tool bar's scrolling never clips it.
    const right = Math.max(8, window.innerWidth - rect.right)
    const roomBelow = window.innerHeight - rect.bottom
    setTheme(resolvedTheme())
    setPopover(roomBelow >= 300 ? { top: rect.bottom + 8, right } : { bottom: window.innerHeight - rect.top + 12, right })
  }

  const empty = shapeCount === 0
  const scope = selectedCount > 0 ? 'selection' : 'Board'

  async function download() {
    setBusy(true)
    setError(null)
    try {
      const shapeIds = view.selection.list()
      const blob = await exportBoard(board, { format, background, scale, shapeIds, theme })
      downloadBlob(blob, exportFileName(format, shapeIds.length > 0))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Export failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="export-menu">
      <button
        ref={toggleRef}
        type="button"
        data-testid="export-toggle"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={toggle}
      >
        <Download size={18} strokeWidth={1.75} />
        Export
        <ChevronDown size={18} strokeWidth={1.75} />
      </button>
      {popover !== null &&
        createPortal(
          <div
            id={popoverId}
            ref={popoverRef}
            role="group"
            aria-label="Export options"
            className="export-popover"
            style={{ top: popover.top, bottom: popover.bottom, right: popover.right }}
          >
            <label>
              Format{' '}
              <select
                data-testid="export-format"
                value={format}
                onChange={(event) => setFormat(event.target.value as ExportFormat)}
              >
                <option value="png">PNG</option>
                <option value="svg">SVG</option>
              </select>
            </label>
            <label>
              Theme{' '}
              <select
                data-testid="export-theme"
                value={theme}
                onChange={(event) => setTheme(event.target.value === 'dark' ? 'dark' : 'light')}
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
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
            <button
              type="button"
              className="button-primary export-popover__download"
              data-testid="export-download"
              disabled={empty || busy}
              onClick={() => void download()}
            >
              {busy ? 'Exporting…' : `Export ${scope}`}
            </button>
            {empty && (
              <span className="export-popover__hint" data-testid="export-hint">
                Draw something on the Board to export it.
              </span>
            )}
            {error && (
              <span role="alert" className="export-popover__error" data-testid="export-error">
                {error}
              </span>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
