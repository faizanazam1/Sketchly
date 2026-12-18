import { type CSSProperties, useSyncExternalStore } from 'react'
import type { BoardView } from '../canvas/BoardView'
import type { ShapeProps } from '../board/types'

/** Fixed palettes. Each entry is a label (also used in test IDs) and the stored value. */
export const STROKE_COLORS = [
  { name: 'black', value: '#1e1e1e' },
  { name: 'red', value: '#e03131' },
  { name: 'green', value: '#2f9e44' },
  { name: 'blue', value: '#1971c2' },
  { name: 'orange', value: '#f08c00' },
  { name: 'violet', value: '#6741d9' },
] as const

export const FILL_COLORS = [
  { name: 'none', value: 'transparent' },
  { name: 'yellow', value: '#ffec99' },
  { name: 'green', value: '#b2f2bb' },
  { name: 'blue', value: '#a5d8ff' },
  { name: 'red', value: '#ffc9c9' },
  { name: 'grey', value: '#dee2e6' },
] as const

export const STROKE_WIDTHS = [1, 2, 4, 8] as const

/** Font sizes for text and sticky notes, in Board units. */
export const FONT_SIZES = [14, 20, 28, 40] as const

export const STICKY_COLORS = [
  { name: 'yellow', value: '#ffec99' },
  { name: 'green', value: '#b2f2bb' },
  { name: 'blue', value: '#a5d8ff' },
  { name: 'pink', value: '#fcc2d7' },
  { name: 'grey', value: '#dee2e6' },
] as const

// The panel's height is always reserved (style-panel-slot in boardChrome.css), even with nothing selected.
// Showing it on selection would move the canvas mid-gesture, and the pointer-up would then land on a different spot.

interface StylePanelProps {
  readonly view: BoardView
}

/**
 * Style and stacking controls for the selected Shapes. Shown only while something is selected.
 * Each change is one Commit. The chosen style also becomes the style of new Shapes.
 */
export function StylePanel({ view }: StylePanelProps) {
  const state = useSyncExternalStore(view.subscribe, view.getState)
  const current = state.selectedStyle
  const pick = (props: ShapeProps) => view.applyStyle(props)

  return (
    <div className="style-panel-slot">
      {current && (
        // A disabled fieldset disables every control in it while the Board is read-only.
        <fieldset
          role="toolbar"
          aria-label="Style"
          disabled={state.readOnlyReason !== null}
          data-testid="style-panel"
          className="style-panel"
        >
          <span>
            Stroke{' '}
            {STROKE_COLORS.map((color) => (
              <button
                key={color.name}
                type="button"
                data-testid={`stroke-${color.name}`}
                aria-label={`Stroke ${color.name}`}
                aria-pressed={current.strokeColor === color.value}
                title={`Stroke ${color.name}`}
                onClick={() => pick({ strokeColor: color.value })}
                className={swatchClass(color.value)}
                style={swatchColour(color.value)}
              />
            ))}
          </span>
          {state.selectedKind !== 'text' && state.selectedKind !== 'sticky' && <span>
            Fill{' '}
            {FILL_COLORS.map((color) => (
              <button
                key={color.name}
                type="button"
                data-testid={`fill-${color.name}`}
                aria-label={`Fill ${color.name}`}
                aria-pressed={current.fillColor === color.value}
                title={`Fill ${color.name}`}
                onClick={() => pick({ fillColor: color.value })}
                className={swatchClass(color.value)}
                style={swatchColour(color.value)}
              />
            ))}
          </span>}
          {state.selectedFontSize !== null && (
            <span>
              Font{' '}
              {FONT_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  data-testid={`font-size-${size}`}
                  aria-pressed={state.selectedFontSize === size}
                  onClick={() => pick({ fontSize: size })}
                >
                  {size}
                </button>
              ))}
            </span>
          )}
          {state.selectedStickyColor !== null && (
            <span>
              Sticky{' '}
              {STICKY_COLORS.map((color) => (
                <button
                  key={color.name}
                  type="button"
                  data-testid={`sticky-${color.name}`}
                  aria-label={`Sticky ${color.name}`}
                  aria-pressed={state.selectedStickyColor === color.value}
                  title={`Sticky ${color.name}`}
                  onClick={() => pick({ stickyColor: color.value })}
                  className={swatchClass(color.value)}
                  style={swatchColour(color.value)}
                />
              ))}
            </span>
          )}
          {state.selectedKind !== 'text' && state.selectedKind !== 'sticky' && <span>
            Width{' '}
            {STROKE_WIDTHS.map((width) => (
              <button
                key={width}
                type="button"
                data-testid={`width-${width}`}
                aria-pressed={current.strokeWidth === width}
                onClick={() => pick({ strokeWidth: width })}
              >
                {width}
              </button>
            ))}
          </span>}
          <span>
            Order{' '}
            <button
              type="button"
              data-testid="bring-to-front"
              title="Bring to front (Ctrl/Cmd+Shift+] or ])"
              onClick={() => view.bringToFront()}
            >
              Front
            </button>{' '}
            <button
              type="button"
              data-testid="send-to-back"
              title="Send to back (Ctrl/Cmd+Shift+[ or [)"
              onClick={() => view.sendToBack()}
            >
              Back
            </button>
          </span>
        </fieldset>
      )}
    </div>
  )
}

/** A colour swatch. The colour is data, so it stays inline; everything else about the swatch is in CSS. */
function swatchColour(color: string): CSSProperties | undefined {
  return color === 'transparent' ? undefined : { background: color }
}

function swatchClass(color: string): string {
  return color === 'transparent' ? 'swatch swatch--none' : 'swatch'
}
