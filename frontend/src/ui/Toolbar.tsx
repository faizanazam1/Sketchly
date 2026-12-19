import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import {
  Circle,
  MoveUpRight,
  MousePointer2,
  Slash,
  Pencil,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import type { BoardView } from '../canvas/BoardView'
import { TOOLS, type ToolId } from '../tools/registry'
import { MORE_SHAPE_ICONS, ShapesMenu, isMoreShape } from './ShapesMenu'
import './Toolbar.css'

/** The icon for each tool. A tool without an entry here would show no icon, so every tool has one. */
const TOOL_ICONS: Record<ToolId, LucideIcon> = {
  select: MousePointer2,
  rectangle: Square,
  ellipse: Circle,
  ...MORE_SHAPE_ICONS,
  freehand: Pencil,
  text: Type,
  sticky: StickyNote,
  arrow: MoveUpRight,
  line: Slash,
}

interface ToolbarProps {
  readonly view: BoardView
  /**
   * Whether this toolbar answers the keyboard shortcuts. Defaults to true. The Conflict lab shows
   * one toolbar per Participant and passes true only for the focused one.
   */
  readonly keyboard?: boolean
  /** Controls placed after Delete, in the same scrolling row (the Board's style controls and Export). */
  readonly children?: ReactNode
}

/**
 * Tool buttons, undo, redo and delete, plus the keyboard shortcuts for them. The tools come from
 * the registry, so a new tool appears here with no changes to this component. The buttons are icons:
 * each keeps its name as its accessible name, and shows the name and shortcut as a tooltip.
 */
export function Toolbar({ view, keyboard = true, children }: ToolbarProps) {
  const state = useSyncExternalStore(view.subscribe, view.getState)

  useEffect(() => {
    if (!keyboard) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return
      const stacking = stackingShortcut(event)
      if (stacking) {
        event.preventDefault()
        if (stacking === 'front') view.bringToFront()
        else view.sendToBack()
        return
      }
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z') {
          event.preventDefault()
          if (event.shiftKey) view.redo()
          else view.undo()
        } else if (key === 'y') {
          event.preventDefault()
          view.redo()
        }
        return
      }
      if (event.altKey) return
      if (key === 'delete' || key === 'backspace') {
        event.preventDefault()
        view.deleteSelection()
        return
      }
      const tool = TOOLS.find((candidate) => candidate.shortcut === key)
      if (tool) view.chooseTool(tool.id)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [view, keyboard])

  return (
    <div role="toolbar" aria-label="Board tools" className="tool-bar">
      <div className="tool-bar__group">
        {TOOLS.map((tool) => {
          // The extra shapes share one button, placed where the first of them would be.
          if (isMoreShape(tool.id)) {
            return tool.id === 'diamond' ? (
              <ShapesMenu key="more-shapes" view={view} toolId={state.toolId} disabled={state.readOnlyReason !== null} />
            ) : null
          }
          const Icon = TOOL_ICONS[tool.id]
          return (
            <button
              key={tool.id}
              type="button"
              className="tool-button"
              data-testid={`tool-${tool.id}`}
              aria-label={tool.label}
              aria-pressed={state.toolId === tool.id}
              title={`${tool.label} (${tool.shortcut.toUpperCase()})`}
              disabled={state.readOnlyReason !== null && tool.id !== 'select'}
              onClick={() => view.chooseTool(tool.id)}
            >
              <Icon size={18} strokeWidth={1.75} />
            </button>
          )
        })}
      </div>
      <span className="tool-bar__divider" aria-hidden="true" />
      <div className="tool-bar__group">
        <button
          type="button"
          className="tool-button"
          data-testid="undo"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={!state.canUndo || state.readOnlyReason !== null}
          onClick={() => view.undo()}
        >
          <Undo2 size={18} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className="tool-button"
          data-testid="redo"
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          disabled={!state.canRedo || state.readOnlyReason !== null}
          onClick={() => view.redo()}
        >
          <Redo2 size={18} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className="tool-button"
          data-testid="delete"
          aria-label="Delete"
          title="Delete (Del)"
          disabled={state.selectedCount === 0 || state.readOnlyReason !== null}
          onClick={() => view.deleteSelection()}
        >
          <Trash2 size={18} strokeWidth={1.75} />
        </button>
      </div>
      {children}
    </div>
  )
}

/**
 * Stacking shortcuts, matched by physical key so they work on any layout:
 * Ctrl/Cmd+Shift+] brings to front, Ctrl/Cmd+Shift+[ sends to back. Plain ] and [ do the same.
 */
function stackingShortcut(event: KeyboardEvent): 'front' | 'back' | null {
  if (event.altKey) return null
  const modified = event.ctrlKey || event.metaKey
  if (modified && !event.shiftKey) return null
  if (!modified && (event.shiftKey || event.ctrlKey || event.metaKey)) return null
  if (event.code === 'BracketRight') return 'front'
  if (event.code === 'BracketLeft') return 'back'
  return null
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}
