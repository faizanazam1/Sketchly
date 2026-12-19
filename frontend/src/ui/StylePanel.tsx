import { type CSSProperties, useSyncExternalStore } from 'react'
import { ArrowLeftRight, ArrowRight, BringToFront, Minus, SendToBack } from 'lucide-react'
import type { BoardView } from '../canvas/BoardView'
import { type Arrowheads, type ShapeKind, type ShapeProps } from '../board/types'
import { ColorPopover, type NamedColor } from './ColorPopover'
import './StylePanel.css'

/**
 * Palettes. Each entry is a label (also used in test IDs) and the stored value. The first six of each
 * full palette are the quick row on the panel; the rest are behind its "More colours" swatch, which also
 * takes any custom colour.
 */
export const STROKE_PALETTE = [
  { name: 'black', value: '#1e1e1e' },
  { name: 'red', value: '#e03131' },
  { name: 'green', value: '#2f9e44' },
  { name: 'blue', value: '#1971c2' },
  { name: 'orange', value: '#f08c00' },
  { name: 'violet', value: '#6741d9' },
  { name: 'grey', value: '#868e96' },
  { name: 'pink', value: '#c2255c' },
  { name: 'yellow', value: '#fab005' },
  { name: 'teal', value: '#0c8599' },
  { name: 'indigo', value: '#3b5bdb' },
  { name: 'brown', value: '#846358' },
] as const

export const FILL_PALETTE = [
  { name: 'none', value: 'transparent' },
  { name: 'yellow', value: '#ffec99' },
  { name: 'green', value: '#b2f2bb' },
  { name: 'blue', value: '#a5d8ff' },
  { name: 'red', value: '#ffc9c9' },
  { name: 'grey', value: '#dee2e6' },
  { name: 'orange', value: '#ffd8a8' },
  { name: 'pink', value: '#fcc2d7' },
  { name: 'violet', value: '#d0bfff' },
  { name: 'indigo', value: '#bac8ff' },
  { name: 'teal', value: '#96f2d7' },
  { name: 'lime', value: '#d8f5a2' },
  { name: 'white', value: '#ffffff' },
] as const

export const STICKY_PALETTE = [
  { name: 'yellow', value: '#ffec99' },
  { name: 'green', value: '#b2f2bb' },
  { name: 'blue', value: '#a5d8ff' },
  { name: 'pink', value: '#fcc2d7' },
  { name: 'grey', value: '#dee2e6' },
  { name: 'orange', value: '#ffd8a8' },
  { name: 'violet', value: '#d0bfff' },
  { name: 'teal', value: '#96f2d7' },
] as const

export const STROKE_COLORS = STROKE_PALETTE.slice(0, 6)
export const FILL_COLORS = FILL_PALETTE.slice(0, 6)
export const STICKY_COLORS = STICKY_PALETTE.slice(0, 5)

export const STROKE_WIDTHS = [1, 2, 4, 8] as const

/** Font sizes for text and sticky notes, in Board units. */
export const FONT_SIZES = [14, 20, 28, 40] as const

const ARROWHEAD_LABELS: Record<Arrowheads, string> = { none: 'No heads', end: 'One head', both: 'Both heads' }

interface StylePanelProps {
  readonly view: BoardView
}

/**
 * Style and stacking controls, shown over the Board while something is selected or while a drawing tool
 * is active. With a selection each change is one Commit; either way the chosen style also becomes the
 * style of new Shapes.
 */
export function StylePanel({ view }: StylePanelProps) {
  const state = useSyncExternalStore(view.subscribe, view.getState)
  const current = state.selectedStyle
  const pick = (props: ShapeProps) => view.applyStyle(props)
  if (!current || state.styleTarget === null) return null
  const kind = state.selectedKind
  const textual = kind === 'text' || kind === 'sticky'
  const filled = kind !== null && !NO_FILL.has(kind)
  const forSelection = state.styleTarget === 'selection'
  const headChoices: readonly Arrowheads[] = forSelection ? ARROWHEADS_ORDER : ['end', 'both']

  return (
    <>
      {/* A disabled fieldset disables every control in it while the Board is read-only. */}
      <fieldset
        role="toolbar"
        aria-label="Style"
        disabled={state.readOnlyReason !== null}
        data-testid="style-panel"
        className="style-panel"
      >
        <div className="style-group">
          <span className="style-group__label">Stroke</span>
          <div className="swatches">
            <SwatchRow label="Stroke" colors={STROKE_COLORS} value={current.strokeColor} onPick={(value) => pick({ strokeColor: value })} />
            <ColorPopover
              label="Stroke"
              palette={STROKE_PALETTE}
              quick={STROKE_COLORS}
              value={current.strokeColor}
              onPick={(value) => pick({ strokeColor: value })}
            />
          </div>
        </div>
        {filled && (
          <div className="style-group">
            <span className="style-group__label">Fill</span>
            <div className="swatches">
              <SwatchRow label="Fill" colors={FILL_COLORS} value={current.fillColor} onPick={(value) => pick({ fillColor: value })} />
              <ColorPopover
                label="Fill"
                palette={FILL_PALETTE}
                quick={FILL_COLORS}
                value={current.fillColor}
                onPick={(value) => pick({ fillColor: value })}
              />
            </div>
          </div>
        )}
        {state.selectedFontSize !== null && (
          <div className="style-group">
            <span className="style-group__label">Font</span>
            <div className="segmented" role="group" aria-label="Font size">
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
            </div>
          </div>
        )}
        {state.selectedStickyColor !== null && (
          <div className="style-group">
            <span className="style-group__label">Sticky</span>
            <div className="swatches">
              <SwatchRow
                label="Sticky"
                colors={STICKY_COLORS}
                value={state.selectedStickyColor}
                onPick={(value) => pick({ stickyColor: value })}
              />
              <ColorPopover
                label="Sticky"
                palette={STICKY_PALETTE}
                quick={STICKY_COLORS}
                value={state.selectedStickyColor}
                onPick={(value) => pick({ stickyColor: value })}
              />
            </div>
          </div>
        )}
        {!textual && (
          <div className="style-group">
            <span className="style-group__label">Width</span>
            <div className="segmented" role="group" aria-label="Width">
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
            </div>
          </div>
        )}
        {state.selectedArrowheads !== null && (
          <div className="style-group">
            <span className="style-group__label">Heads</span>
            <div className="segmented" role="group" aria-label="Arrowheads">
              {headChoices.map((heads) => (
                <button
                  key={heads}
                  type="button"
                  data-testid={`arrowheads-${heads}`}
                  aria-label={ARROWHEAD_LABELS[heads]}
                  title={ARROWHEAD_LABELS[heads]}
                  aria-pressed={state.selectedArrowheads === heads}
                  onClick={() => pick({ arrowheads: heads })}
                >
                  <ArrowheadIcon heads={heads} />
                </button>
              ))}
            </div>
          </div>
        )}
        {forSelection && (
        <div className="style-group" role="group" aria-label="Order">
          <button
            type="button"
            className="tool-button"
            data-testid="bring-to-front"
            aria-label="Front"
            title="Front (])"
            onClick={() => view.bringToFront()}
          >
            <BringToFront size={18} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="tool-button"
            data-testid="send-to-back"
            aria-label="Back"
            title="Back ([)"
            onClick={() => view.sendToBack()}
          >
            <SendToBack size={18} strokeWidth={1.75} />
          </button>
        </div>
        )}
      </fieldset>
    </>
  )
}

/** Kinds with no fill: their colour is the stroke alone. */
const NO_FILL: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['text', 'sticky', 'freehand', 'arrow'])

const ARROWHEADS_ORDER: readonly Arrowheads[] = ['none', 'end', 'both']

function ArrowheadIcon({ heads }: { readonly heads: Arrowheads }) {
  const Icon = heads === 'none' ? Minus : heads === 'end' ? ArrowRight : ArrowLeftRight
  return <Icon size={16} strokeWidth={2} aria-hidden="true" />
}

interface SwatchRowProps {
  readonly label: string
  readonly colors: readonly NamedColor[]
  readonly value: string
  readonly onPick: (value: string) => void
}

/** The quick colours of one palette, one button each. */
function SwatchRow({ label, colors, value, onPick }: SwatchRowProps) {
  const key = label.toLowerCase()
  return colors.map((color) => (
    <button
      key={color.name}
      type="button"
      data-testid={`${key}-${color.name}`}
      aria-label={`${label} ${color.name}`}
      aria-pressed={value === color.value}
      title={`${label} ${color.name}`}
      onClick={() => onPick(color.value)}
      className={color.value === 'transparent' ? 'swatch swatch--none' : 'swatch'}
      style={swatchColour(color.value)}
    />
  ))
}

/** A colour swatch. The colour is data, so it stays inline; everything else about the swatch is in CSS. */
function swatchColour(color: string): CSSProperties | undefined {
  return color === 'transparent' ? undefined : { background: color }
}
