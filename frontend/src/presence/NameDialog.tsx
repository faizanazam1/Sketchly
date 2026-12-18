import { useState, type FormEvent } from 'react'
import './presence.css'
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
    <div className="name-dialog-backdrop">
      <div className="name-dialog" role="dialog" aria-modal="true" aria-labelledby="name-dialog-title">
        <form onSubmit={submit}>
          <h2 id="name-dialog-title">{title}</h2>
          <label>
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
            <p className="name-dialog__error" role="alert">
              Enter a name of up to {MAX_NAME_LENGTH} characters.
            </p>
          )}
          <div className="name-dialog__actions">
            {onCancel && (
              <button type="button" onClick={onCancel}>
                Cancel
              </button>
            )}
            <button type="submit" data-testid="name-save">
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
