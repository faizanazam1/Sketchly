import { type CSSProperties, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pipette } from 'lucide-react'
import './ColorPopover.css'

export interface NamedColor {
  readonly name: string
  readonly value: string
}

interface ColorPopoverProps {
  /** What the colours are for, such as "Stroke"; used in labels and test IDs (lower case). */
  readonly label: string
  /** Every colour of the palette, shown as a grid. */
  readonly palette: readonly NamedColor[]
  /** The colours already shown in the row; any other current colour shows on this swatch. */
  readonly quick: readonly NamedColor[]
  readonly value: string
  readonly onPick: (value: string) => void
}

/** `#rgb` or `#rrggbb`, any case. */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** A colour as stored: lower-case `#rrggbb`. Transparent stays as it is. */
export function normalizeColor(value: string): string {
  const lower = value.trim().toLowerCase()
  if (/^#[0-9a-f]{3}$/.test(lower)) return `#${[...lower.slice(1)].map((digit) => digit + digit).join('')}`
  return lower
}

/**
 * The "More colours" swatch of a palette row. It opens a popover with the whole palette and a
 * custom colour: a hex field and the system colour picker. Each choice is one Commit; the system
 * picker commits once, when it closes, rather than on every move inside it. The swatch shows the
 * current colour when it is not one of the row's quick colours.
 */
export function ColorPopover({ label, palette, quick, value, onPick }: ColorPopoverProps) {
  const [popover, setPopover] = useState<{ bottom?: number; top?: number; left: number } | null>(null)
  const id = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const nativeRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value === 'transparent' ? '' : value)
  const open = popover !== null
  const key = label.toLowerCase()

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

  // The system picker reports every move as `input`; only `change` (when it closes) commits.
  useEffect(() => {
    const input = nativeRef.current
    if (!input) return
    const onChange = () => onPick(normalizeColor(input.value))
    input.addEventListener('change', onChange)
    return () => input.removeEventListener('change', onChange)
  }, [open, onPick])

  const toggle = () => {
    if (open) {
      setPopover(null)
      return
    }
    const rect = toggleRef.current?.getBoundingClientRect()
    if (!rect) return
    setDraft(value === 'transparent' ? '' : value)
    const left = Math.min(Math.max(8, rect.left - 100), window.innerWidth - 8 - 232)
    const roomBelow = window.innerHeight - rect.bottom
    setPopover(roomBelow >= 300 ? { top: rect.bottom + 10, left } : { bottom: window.innerHeight - rect.top + 10, left })
  }

  const applyDraft = () => {
    const candidate = draft.startsWith('#') ? draft : `#${draft}`
    if (HEX.test(candidate) && normalizeColor(candidate) !== value) onPick(normalizeColor(candidate))
  }

  const custom = value !== 'transparent' && !quick.some((color) => color.value === value)
  const nativeValue = HEX.test(value) ? normalizeColor(value) : '#000000'

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        data-testid={`${key}-more`}
        aria-label={`More ${key} colours`}
        title={`More ${key} colours`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={custom ? 'swatch swatch--more swatch--custom' : 'swatch swatch--more'}
        style={custom ? ({ '--swatch-custom': value } as CSSProperties) : undefined}
        aria-pressed={custom}
        onClick={toggle}
      />
      {popover !== null &&
        createPortal(
          <div
            id={id}
            ref={popoverRef}
            role="dialog"
            aria-label={`${label} colour`}
            className="color-popover"
            style={{ top: popover.top, bottom: popover.bottom, left: popover.left }}
          >
            <div className="color-popover__grid">
              {palette.map((color) => (
                <button
                  key={color.name}
                  type="button"
                  data-testid={`${key}-palette-${color.name}`}
                  aria-label={`${label} ${color.name}`}
                  title={`${label} ${color.name}`}
                  aria-pressed={value === color.value}
                  className={color.value === 'transparent' ? 'swatch swatch--none' : 'swatch'}
                  style={color.value === 'transparent' ? undefined : { background: color.value }}
                  onClick={() => onPick(color.value)}
                />
              ))}
            </div>
            <div className="color-popover__custom">
              <label className="color-popover__native" title="Pick any colour">
                <input
                  ref={nativeRef}
                  type="color"
                  data-testid={`${key}-picker`}
                  aria-label={`Pick any ${key} colour`}
                  defaultValue={nativeValue}
                  key={nativeValue}
                />
                <Pipette size={14} strokeWidth={2} aria-hidden="true" />
              </label>
              <input
                type="text"
                inputMode="text"
                spellCheck={false}
                maxLength={7}
                data-testid={`${key}-hex`}
                aria-label={`${label} hex colour`}
                placeholder="#1e1e1e"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') applyDraft()
                }}
                onBlur={applyDraft}
                className="color-popover__hex"
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
