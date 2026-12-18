import { useState } from 'react'
import { Notice } from './Notice'
import './MyVersion.css'
import type { BoardModel } from '../board/BoardModel'
import { downloadBlob, exportBoard, exportFileName, type ExportFormat } from '../export/exportBoard'
import { refusalMessage } from '../sync/refusal'
import type { RefusalReason } from '../sync/WebsocketProvider'

interface MyVersionDownloadsProps {
  /** This tab's local copy: what the Participant has drawn, whether or not the server kept it. */
  readonly board: BoardModel
}

/** "Download my version" as PNG or SVG: the whole local copy, exported exactly as the Export menu does. */
export function MyVersionDownloads({ board }: MyVersionDownloadsProps) {
  const [error, setError] = useState<string | null>(null)

  async function download(format: ExportFormat) {
    setError(null)
    try {
      const blob = await exportBoard(board, { format, background: true, scale: 1 })
      downloadBlob(blob, exportFileName(format, false))
    } catch (failure) {
      setError(failure instanceof Error && failure.message === 'Nothing to export' ? 'This Board is empty.' : 'Download failed.')
    }
  }

  return (
    <div role="group" aria-label="My version" className="my-version" data-testid="my-version">
      <button type="button" data-testid="download-my-version-png" onClick={() => void download('png')}>
        Download my version (PNG)
      </button>
      <button type="button" data-testid="download-my-version-svg" onClick={() => void download('svg')}>
        Download my version (SVG)
      </button>
      {error && (
        <span className="my-version__error" data-testid="my-version-error">
          {error}
        </span>
      )}
    </div>
  )
}

interface RefusedNoticeProps {
  readonly reason: RefusalReason
  readonly board: BoardModel
  readonly onDiscard: () => void
}

/**
 * The server refused this tab's changes, so they are not on the Board and never will be. The notice
 * names the reason, offers the local copy as a download, and discards the changes on request.
 */
export function RefusedNotice({ reason, board, onDiscard }: RefusedNoticeProps) {
  return (
    <Notice
      variant="danger"
      role="alert"
      data-testid="refused-notice"
      actions={
        <>
          <MyVersionDownloads board={board} />
          <button type="button" data-testid="discard-my-changes" onClick={onDiscard}>
            Discard my changes
          </button>
        </>
      }
    >
      {refusalMessage(reason)}
    </Notice>
  )
}
