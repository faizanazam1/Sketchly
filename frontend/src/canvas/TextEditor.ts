import { canvasPalette } from './palette'
import type { BoardModel } from '../board/BoardModel'
import type { Box, Shape } from '../board/types'
import { boardFont, lineHeightOf, TEXT_PADDING } from './textLayout'
import { diffText, mapCaret } from './textEdit'

/** What the editor needs from the canvas: where a Board-space box sits, in CSS pixels. */
export interface EditorHost {
  /** A Board-space box in CSS pixels, relative to the canvas. */
  boardToScreenBox(box: Box): Box
  /** CSS pixels per Board unit, so font size and padding follow the zoom. */
  screenScale(): number
}

type TextShapeLike = Extract<Shape, { kind: 'text' | 'sticky' }>

/**
 * The text box over the canvas for one text or sticky Shape. Typing is committed through the Board
 * model per input event (insertText and deleteText), so each keystroke is one Commit and one undo
 * step. Remote changes to the Shape's text are written back into the box, keeping the caret.
 *
 * Closing (Escape, blur, or the canvas being pressed) removes the box. A Shape whose text is empty
 * at that point is deleted in one Commit, so an unused placed Shape leaves nothing behind.
 */
export class TextEditor {
  private readonly textarea: HTMLTextAreaElement
  private readonly unsubscribe: () => void
  private closed = false
  /** True while this editor applies its own Commit, so the echo does not rewrite the box. */
  private applying = false

  constructor(
    private readonly board: BoardModel,
    readonly shapeId: string,
    private readonly host: EditorHost,
    container: HTMLElement,
    private readonly onClose: () => void,
  ) {
    this.textarea = document.createElement('textarea')
    this.textarea.dataset.testid = 'text-editor'
    this.textarea.className = 'board-text-editor'
    this.textarea.setAttribute('aria-label', 'Text')
    this.textarea.spellcheck = false
    this.textarea.value = this.shape()?.text ?? ''
    this.textarea.addEventListener('input', this.onInput)
    this.textarea.addEventListener('keydown', this.onKeyDown)
    this.textarea.addEventListener('blur', this.onBlur)
    container.appendChild(this.textarea)
    this.unsubscribe = board.subscribe((changed) => {
      if (changed.has(shapeId)) this.onRemoteOrEcho()
    })
    this.position()
    this.textarea.focus()
    this.textarea.setSelectionRange(this.textarea.value.length, this.textarea.value.length)
  }

  /** Move and size the box to the Shape's current box. Called when the Shape or the canvas changes. */
  position(): void {
    const shape = this.shape()
    if (!shape || this.closed) return
    const box = this.host.boardToScreenBox(shape)
    const scale = this.host.screenScale()
    const style = this.textarea.style
    const lineHeight = lineHeightOf(shape.fontSize) * scale
    style.position = 'absolute'
    style.boxSizing = 'border-box'
    style.left = `${box.x}px`
    style.top = `${box.y}px`
    style.width = `${box.width}px`
    style.height = `${box.height}px`
    style.padding = `${TEXT_PADDING * scale}px`
    style.font = boardFont(shape.fontSize * scale)
    style.lineHeight = `${lineHeight}px`
    style.color = shape.strokeColor
    style.background = shape.kind === 'sticky' ? shape.stickyColor : 'transparent'
    style.border = `1px dashed ${canvasPalette().accent}`
    style.outline = 'none'
    style.resize = 'none'
    style.overflow = 'hidden'
    style.zIndex = '1'
  }

  /** Close the editor. Empty text leaves no Shape behind (one Commit). Idempotent. */
  close(): void {
    if (this.closed) return
    const shape = this.shape()
    this.closed = true
    this.unsubscribe()
    this.textarea.removeEventListener('blur', this.onBlur)
    this.textarea.remove()
    this.onClose()
    if (shape && shape.text === '') this.board.deleteShapes([this.shapeId])
  }

  private shape(): TextShapeLike | undefined {
    const shape = this.board.getShape(this.shapeId)
    return shape && (shape.kind === 'text' || shape.kind === 'sticky') ? shape : undefined
  }

  /** Each input event becomes one insertText or deleteText. The box already shows the new value. */
  private readonly onInput = (): void => {
    const change = diffText(this.shapeText(), this.textarea.value)
    this.applying = true
    try {
      // One keystroke, one Commit: the delete and the insert of a replacement share a transaction.
      this.board.replaceText(this.shapeId, change.index, change.removed, change.inserted)
    } finally {
      this.applying = false
    }
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      this.close()
      return
    }
    // Undo and redo go through the Board model, so they touch only this Participant's Commits.
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) this.board.redo()
      else this.board.undo()
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault()
      this.board.redo()
    }
  }

  private readonly onBlur = (): void => {
    this.close()
  }

  private shapeText(): string {
    return this.shape()?.text ?? ''
  }

  /** A change from another copy, or the echo of an undo: bring the box in line with the Board. */
  private onRemoteOrEcho(): void {
    if (this.closed || this.applying) return
    const shape = this.shape()
    if (!shape) {
      // Deleted by someone else (or undone): nothing to edit any more.
      this.close()
      return
    }
    const previous = this.textarea.value
    if (shape.text === previous) return
    const caret = this.textarea.selectionStart ?? previous.length
    const nextCaret = mapCaret(previous, shape.text, caret)
    this.textarea.value = shape.text
    this.textarea.setSelectionRange(nextCaret, nextCaret)
    this.position()
  }
}
