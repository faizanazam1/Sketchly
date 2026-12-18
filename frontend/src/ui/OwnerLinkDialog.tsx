import { useState } from 'react'
import { copyText } from './CopyLinks'

interface OwnerLinkDialogProps {
  /** The Owner link, as created: `<origin>/board#<ownerSecret>`. */
  readonly link: string
  readonly onDismiss: () => void
}

/**
 * Shown once, right after a Board is created, with a prompt to bookmark the link. The creator's browser
 * keeps the Owner secret in the local registry, so the Owner menu works after a reload; this dialog does not.
 */
export function OwnerLinkDialog({ link, onDismiss }: OwnerLinkDialogProps) {
  const [status, setStatus] = useState('')

  const copy = async () => {
    const ok = await copyText(link)
    setStatus(ok ? 'Owner link copied' : 'Copying failed; select the link above and copy it')
  }

  return (
    <section role="dialog" aria-labelledby="owner-link-title" data-testid="owner-link-dialog" className="owner-link-dialog">
      <h2 id="owner-link-title">Your Owner link</h2>
      <p>
        Bookmark this link now. It is the only way to lock, unlock and manage this Board from another browser, and it
        is shown only this once. Anyone who has it can do all of that, so keep it private.
      </p>
      <input
        readOnly
        aria-label="Owner link"
        data-testid="owner-link-value"
        value={link}
        onFocus={(event) => event.currentTarget.select()}
        style={{ width: '100%', maxWidth: 640 }}
      />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
        <button type="button" data-testid="owner-link-copy" onClick={() => void copy()}>
          Copy Owner link
        </button>
        <button type="button" data-testid="owner-link-dismiss" onClick={onDismiss}>
          I&apos;ve bookmarked it
        </button>
        <span role="status" data-testid="owner-link-status">
          {status}
        </span>
      </div>
    </section>
  )
}
