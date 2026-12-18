import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { BoardModel } from './BoardModel'

describe('fingerprint', () => {
  it('is equal for a live copy and a copy rebuilt from its individual updates after undo-heavy editing', () => {
    const live = new BoardModel()
    const updates: Uint8Array[] = []
    live.doc.on('update', (update: Uint8Array) => updates.push(update))
    for (let i = 0; i < 20; i++) {
      live.createShape({ kind: 'rectangle', x: i, y: i, width: 10, height: 10 })
      if (i % 3 === 0) live.undo()
      if (i % 5 === 0) live.redo()
    }
    const rebuilt = new BoardModel()
    for (const update of [...updates].reverse()) Y.applyUpdate(rebuilt.doc, update)

    expect(rebuilt.getShapes()).toEqual(live.getShapes())
    expect(rebuilt.fingerprint()).toBe(live.fingerprint())
  })

  it('differs when the copies hold different Commits', () => {
    const a = new BoardModel()
    const b = new BoardModel()
    a.createShape({ kind: 'rectangle', x: 0, y: 0, width: 10, height: 10 })
    expect(a.fingerprint()).not.toBe(b.fingerprint())
  })
})
