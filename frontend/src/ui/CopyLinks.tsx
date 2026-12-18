import { useEffect, useState } from 'react'
import { Check, Eye, Link } from 'lucide-react'
import type { SessionInfo } from '../sync/messages'
import * as localCopy from '../sync/localCopy'
import './CopyLinks.css'

interface CopyLinksProps {
  /** The link secret this tab opened the Board with. */
  readonly secret: string
  /** The server's session message, once it has arrived. */
  readonly session: SessionInfo | null
  /** The role this tab acts with (the session's, or the one remembered for this link). */
  readonly role: 'editor' | 'viewer'
  /** Changes when the Owner replaces a link, so the offered links are read again from the registry. */
  readonly revision?: string | null
}

/**
 * "Copy Edit link" and "Copy View link". Only links this browser can legitimately hand out are
 * offered: an Editor who opened through an Edit link copies that link, a Viewer copies only the
 * View link, and the creator (who knows both secrets) copies either. The Owner link is never
 * offered here.
 */
export function CopyLinks({ secret, session, role, revision = null }: CopyLinksProps) {
  const [known, setKnown] = useState<localCopy.KnownLinks>({})
  const [status, setStatus] = useState('')
  // The link whose copy just succeeded: its icon shows a check for a moment.
  const [copied, setCopied] = useState<'edit' | 'view' | null>(null)

  useEffect(() => {
    if (copied === null) return
    const timer = window.setTimeout(() => setCopied(null), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])

  useEffect(() => {
    let cancelled = false
    void localCopy.getKnownLinks(secret).then((links) => {
      if (!cancelled) setKnown(links)
    })
    return () => {
      cancelled = true
    }
  }, [secret, revision])

  const effectiveRole = session?.role ?? role
  // The secret this tab opened with is its own link only when the server says it is a plain Edit link.
  const openedAsEdit = session !== null && session.role === 'editor' && !session.owner
  const editSecret = effectiveRole === 'viewer' ? undefined : openedAsEdit ? secret : known.editSecret
  const viewSecret = effectiveRole === 'viewer' ? secret : known.viewSecret

  if (editSecret === undefined && viewSecret === undefined) return null

  const copy = async (kind: 'edit' | 'view', label: string, linkSecret: string) => {
    const ok = await copyText(linkUrl(linkSecret))
    setStatus(ok ? `${label} copied` : 'Copying failed; the link is in the address bar of its own tab')
    if (ok) setCopied(kind)
  }

  return (
    <div role="group" aria-label="Copy links" data-testid="copy-links" className="copy-links">
      {editSecret !== undefined && (
        <button
          type="button"
          data-testid="copy-edit-link"
          aria-label="Copy Edit link"
          title="Copy Edit link"
          onClick={() => void copy('edit', 'Edit link', editSecret)}
        >
          {copied === 'edit' ? (
            <Check size={18} strokeWidth={1.75} className="copy-links__check" />
          ) : (
            <Link size={18} strokeWidth={1.75} />
          )}
          <span className="copy-links__label">Copy Edit link</span>
        </button>
      )}
      {viewSecret !== undefined && (
        <button
          type="button"
          data-testid="copy-view-link"
          aria-label="Copy View link"
          title="Copy View link"
          onClick={() => void copy('view', 'View link', viewSecret)}
        >
          {copied === 'view' ? (
            <Check size={18} strokeWidth={1.75} className="copy-links__check" />
          ) : (
            <Eye size={18} strokeWidth={1.75} />
          )}
          <span className="copy-links__label">Copy View link</span>
        </button>
      )}
      <span role="status" data-testid="copy-status" className="copy-links__status">
        {status}
      </span>
    </div>
  )
}

/** How long the copied check stays on a link button. */
const COPIED_MS = 1500

/** The page address for a link secret. The secret stays in the fragment, so it never reaches a server. */
function linkUrl(secret: string): string {
  return `${window.location.origin}/board#${secret}`
}

/** Copy text to the clipboard, falling back to a hidden text field where the Clipboard API is refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the text-field copy below.
  }
  const field = document.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.style.position = 'fixed'
  field.style.opacity = '0'
  document.body.appendChild(field)
  field.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
  }
}
