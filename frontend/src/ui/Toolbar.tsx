import { useEffect, useSyncExternalStore } from 'react'
import type { BoardView } from '../canvas/BoardView'
import { TOOLS } from '../tools/registry'

interface ToolbarProps {
  readonly view: BoardView
  /**
   * Whether this toolbar answers the keyboard shortcuts. Defaults to true. The Conflict lab shows
   * one toolbar per Participant and passes true only for the focused one.
   */
  readonly keyboard?: boolean
}

/**
 * Tool buttons, undo, redo and delete, plus the keyboard shortcuts for them. The tools come from
 * the registry, so a new tool appears here with no changes to this component.
 */
export function Toolbar({ view, keyboard = true }: ToolbarProps) {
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
    <div role="toolbar" aria-label="Board tools" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '8px 0' }}>
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          type="button"
          data-testid={`tool-${tool.id}`}
          aria-pressed={state.toolId === tool.id}
          title={`${tool.label} (${tool.shortcut.toUpperCase()})`}
          disabled={state.readOnlyReason !== null && tool.id !== 'select'}
          onClick={() => view.chooseTool(tool.id)}
          style={state.toolId === tool.id ? { fontWeight: 'bold', outline: '2px solid #4a7bd0' } : undefined}
        >
          {tool.label}
        </button>
      ))}
      <button
        type="button"
        data-testid="undo"
        disabled={!state.canUndo || state.readOnlyReason !== null}
        onClick={() => view.undo()}
      >
        Undo
      </button>
      <button
        type="button"
        data-testid="redo"
        disabled={!state.canRedo || state.readOnlyReason !== null}
        onClick={() => view.redo()}
      >
        Redo
      </button>
      <button
        type="button"
        data-testid="delete"
        disabled={state.selectedCount === 0 || state.readOnlyReason !== null}
        onClick={() => view.deleteSelection()}
      >
        Delete
      </button>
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
