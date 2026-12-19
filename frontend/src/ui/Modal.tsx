import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './Modal.css'

/** The open modals, innermost last. Only the innermost one traps focus and answers Escape. */
const openModals: string[] = []

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface ModalProps {
  /** The id of the dialog's title element, which names the dialog. */
  readonly titleId: string
  readonly testId?: string
  /** Called on Escape. Omit it where closing is not allowed. */
  readonly onClose?: () => void
  readonly children: ReactNode
}

/**
 * A modal card over a translucent backdrop. Focus moves into the card when it opens (to the element marked
 * `data-autofocus`, else the first focusable one), Tab stays inside it, and focus returns to where it was
 * when it closes.
 */
export function Modal({ titleId, testId, onClose, children }: ModalProps) {
  const id = useId()
  const cardRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const card = cardRef.current
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    openModals.push(id)
    if (card) {
      const first = card.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(card)[0]
      ;(first ?? card).focus()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (openModals[openModals.length - 1] !== id || !cardRef.current) return
      if (event.key === 'Escape' && closeRef.current) {
        event.preventDefault()
        event.stopPropagation()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const inside = focusables(cardRef.current)
      if (inside.length === 0) {
        event.preventDefault()
        return
      }
      const active = document.activeElement
      const first = inside[0]
      const last = inside[inside.length - 1]
      if (event.shiftKey && (active === first || !cardRef.current.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !cardRef.current.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      openModals.splice(openModals.indexOf(id), 1)
      if (returnTo?.isConnected) returnTo.focus()
    }
  }, [id])

  // Portalled to the body: a parent with a transform or filter (the toolbar has one) would
  // otherwise become the fixed backdrop's containing block and squeeze the dialog into itself.
  return createPortal(
    <div className="modal-backdrop">
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className="modal"
        tabIndex={-1}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
}
