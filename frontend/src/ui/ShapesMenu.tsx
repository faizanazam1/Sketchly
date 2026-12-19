import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Cloud, Diamond, Heart, Hexagon, Star, Triangle, type LucideIcon } from 'lucide-react'
import type { BoardView } from '../canvas/BoardView'
import { MORE_SHAPE_TOOLS } from '../tools/geoTools'
import type { ToolId } from '../tools/registry'
import './ShapesMenu.css'

type MoreShapeId = (typeof MORE_SHAPE_TOOLS)[number]['id']

export const MORE_SHAPE_ICONS: Record<MoreShapeId, LucideIcon> = {
  diamond: Diamond,
  triangle: Triangle,
  hexagon: Hexagon,
  star: Star,
  cloud: Cloud,
  heart: Heart,
}

export function isMoreShape(id: ToolId): id is MoreShapeId {
  return MORE_SHAPE_TOOLS.some((tool) => tool.id === id)
}

interface ShapesMenuProps {
  readonly view: BoardView
  readonly toolId: ToolId
  readonly disabled: boolean
}

/**
 * The "More shapes" tool button. It shows the last of these shapes used and opens a menu of all of
 * them; choosing one makes it the active tool. Their keyboard shortcuts work without the menu. The
 * menu is fixed to the viewport, so the scrolling tool bar never clips it, and it closes on Escape,
 * a choice or a click outside it.
 */
export function ShapesMenu({ view, toolId, disabled }: ShapesMenuProps) {
  const [last, setLast] = useState<MoreShapeId>(MORE_SHAPE_TOOLS[0].id)
  const [popover, setPopover] = useState<{ top?: number; bottom?: number; left: number } | null>(null)
  const menuId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const open = popover !== null
  const active = isMoreShape(toolId)
  const shown = active ? toolId : last
  const Icon = MORE_SHAPE_ICONS[shown]

  // A shortcut can pick one of these shapes without the menu; the button then keeps showing it.
  const [seenToolId, setSeenToolId] = useState(toolId)
  if (toolId !== seenToolId) {
    setSeenToolId(toolId)
    if (isMoreShape(toolId)) setLast(toolId)
  }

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
      if (toggleRef.current?.contains(target) || menuRef.current?.contains(target)) return
      close(false)
    }
    const onResize = () => close(false)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', onResize)
    // Focus the current choice, so the arrow keys and Enter work at once.
    menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"], button')?.focus()
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  const toggle = () => {
    if (open) {
      setPopover(null)
      return
    }
    const rect = toggleRef.current?.getBoundingClientRect()
    if (!rect) return
    const left = Math.min(Math.max(8, rect.left - 8), window.innerWidth - 8 - 208)
    const roomBelow = window.innerHeight - rect.bottom
    setPopover(roomBelow >= 220 ? { top: rect.bottom + 8, left } : { bottom: window.innerHeight - rect.top + 12, left })
  }

  const choose = (id: MoreShapeId) => {
    setLast(id)
    view.chooseTool(id)
    setPopover(null)
    toggleRef.current?.focus()
  }

  // Arrow keys move between the choices, as in a grid of three columns.
  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (index < 0) return
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[event.key]
    if (step === undefined) return
    event.preventDefault()
    buttons[(index + step + buttons.length) % buttons.length]?.focus()
  }

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        className="tool-button shapes-menu__toggle"
        data-testid="tool-more-shapes"
        aria-label={`More shapes: ${labelOf(shown)}`}
        title="More shapes"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-pressed={active}
        disabled={disabled}
        onClick={toggle}
      >
        <Icon size={18} strokeWidth={1.75} />
        <ChevronDown className="shapes-menu__chevron" size={10} strokeWidth={2.5} aria-hidden="true" />
      </button>
      {popover !== null &&
        createPortal(
          <div
            id={menuId}
            ref={menuRef}
            role="menu"
            aria-label="More shapes"
            className="shapes-menu"
            style={{ top: popover.top, bottom: popover.bottom, left: popover.left }}
            onKeyDown={onMenuKeyDown}
          >
            {MORE_SHAPE_TOOLS.map((tool) => {
              const ShapeIcon = MORE_SHAPE_ICONS[tool.id]
              return (
                <button
                  key={tool.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={toolId === tool.id}
                  data-testid={`tool-${tool.id}`}
                  title={`${tool.label} (${tool.shortcut.toUpperCase()})`}
                  className="shapes-menu__item"
                  onClick={() => choose(tool.id)}
                >
                  <ShapeIcon size={20} strokeWidth={1.75} />
                  <span>{tool.label}</span>
                </button>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}

function labelOf(id: MoreShapeId): string {
  return MORE_SHAPE_TOOLS.find((tool) => tool.id === id)?.label ?? id
}

