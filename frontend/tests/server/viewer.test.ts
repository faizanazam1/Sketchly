/**
 * Viewers through the server's public surface: a View link connection is read-only. Its updates
 * are refused and reported, never reach other Participants or storage, and its awareness is
 * still relayed so it shows in Presence.
 */
import { describe, expect, inject, it } from 'vitest'
import { newBoard, TestClient, waitFor } from './harness'
import { delay, restartServer } from './support'

const rect = { kind: 'rectangle' as const, x: 0, y: 0, width: 10, height: 10 }

describe('Viewers on the server', () => {
  it('reports the role in the session message', async () => {
    const board = await newBoard()
    const editor = new TestClient(board.editSecret)
    const viewer = new TestClient(board.viewSecret)
    try {
      await Promise.all([editor.synced(), viewer.synced()])
      expect(editor.provider.sessionInfo?.role).toBe('editor')
      expect(viewer.provider.sessionInfo).toMatchObject({ role: 'viewer', owner: false })
    } finally {
      editor.close()
      viewer.close()
    }
  })

  it('refuses a Viewer update, reports it, and no other Participant sees it', async () => {
    const board = await newBoard()
    const editor = new TestClient(board.editSecret)
    const viewer = new TestClient(board.viewSecret)
    try {
      await Promise.all([editor.synced(), viewer.synced()])

      viewer.model.createShape(rect)

      await waitFor(
        () => viewer.controls.some((message) => message.type === 'refused' && message.reason === 'viewer'),
        10_000,
        'viewer update was not refused with reason viewer',
      )
      await delay(300)
      expect(viewer.model.getShapes()).toHaveLength(1) // local only, as the server never applied it
      expect(editor.model.getShapes()).toHaveLength(0)
      expect(editor.controls.some((message) => message.type === 'refused')).toBe(false)
    } finally {
      editor.close()
      viewer.close()
    }
  })

  it('refuses sync step 2 content a Viewer brings from its own copy', async () => {
    const board = await newBoard()
    const editor = new TestClient(board.editSecret)
    await editor.synced()
    // Local-only content made before the socket opens: it goes out in the viewer's sync step 2.
    const viewer = new TestClient(board.viewSecret)
    viewer.model.createShape(rect)
    try {
      await viewer.synced()
      await waitFor(
        () => viewer.controls.some((message) => message.type === 'refused' && message.reason === 'viewer'),
        10_000,
        'viewer sync content was not refused',
      )
      await delay(300)
      expect(editor.model.getShapes()).toHaveLength(0)
    } finally {
      editor.close()
      viewer.close()
    }
  })

  it('never stores a Viewer update: after a restart the Board has only what Editors wrote', async () => {
    const board = await newBoard()
    const editor = new TestClient(board.editSecret)
    const viewer = new TestClient(board.viewSecret)
    await Promise.all([editor.synced(), viewer.synced()])
    editor.model.createShape({ ...rect, x: 1 })
    viewer.model.createShape({ ...rect, x: 2 })
    await waitFor(() => viewer.controls.some((message) => message.type === 'refused'), 10_000, 'not refused')
    editor.close()
    viewer.close()
    // Let the batched update log flush before the server goes away.
    await delay(500)

    await restartServer(inject('stateFile'))

    const reader = new TestClient(board.editSecret)
    try {
      await reader.synced()
      await waitFor(() => reader.model.getShapes().length === 1, 10_000, 'stored Shapes did not reload')
      await delay(200)
      expect(reader.model.getShapes().map((shape) => shape.x)).toEqual([1])
    } finally {
      reader.close()
    }
  })

  it('relays a Viewer awareness state to Editors, marked as a viewer', async () => {
    const board = await newBoard()
    const editor = new TestClient(board.editSecret)
    const viewer = new TestClient(board.viewSecret)
    try {
      await Promise.all([editor.synced(), viewer.synced()])
      viewer.provider.awareness.setLocalState({
        name: 'Vera',
        colour: '#17a2b8',
        role: 'viewer',
        cursor: { x: 5, y: 6 },
        selection: [],
      })
      await waitFor(
        () =>
          [...editor.provider.awareness.getStates().values()].some(
            (state) => (state as { name?: string }).name === 'Vera' && (state as { role?: string }).role === 'viewer',
          ),
        10_000,
        'viewer awareness did not reach the editor',
      )
    } finally {
      editor.close()
      viewer.close()
    }
  })
})
