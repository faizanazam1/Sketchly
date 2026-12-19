import { useState, type FormEvent } from 'react'
import './presence.css'
import { Modal } from '../ui/Modal'
import { Notice } from '../ui/Notice'
import { MAX_NAME_LENGTH, normaliseName } from './identity'

interface NameDialogProps {
  readonly title: string
  readonly initialName?: string
  readonly submitLabel: string
  readonly onSubmit: (name: string) => void
  /** Shown when the Participant can dismiss the dialog (renaming). Omit for the first visit. */
  readonly onCancel?: () => void
}

/** A simple modal asking for the display name. Submitting a valid name calls onSubmit. */
export function NameDialog({ title, initialName = '', submitLabel, onSubmit, onCancel }: NameDialogProps) {
  const [value, setValue] = useState(initialName)
  const [invalid, setInvalid] = useState(false)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = normaliseName(value)
    if (name === null) {
      setInvalid(true)
      return
    }
    onSubmit(name)
  }

  return (
    <Modal titleId="name-dialog-title" onClose={onCancel}>
      <form onSubmit={submit} className="name-dialog">
        <h2 id="name-dialog-title">{title}</h2>
        <label className="name-dialog__field">
          Display name
          <input
            data-testid="name-input"
            value={value}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            onChange={(event) => {
              setValue(event.target.value)
              setInvalid(false)
            }}
          />
        </label>
        {invalid && (
          <Notice variant="danger" role="alert" className="name-dialog__error">
            Enter a name of up to {MAX_NAME_LENGTH} characters.
          </Notice>
        )}
        <div className="modal__actions">
          {onCancel && (
            <button type="button" className="button-ghost" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button type="submit" className="button-primary" data-testid="name-save">
            {submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  )
}
