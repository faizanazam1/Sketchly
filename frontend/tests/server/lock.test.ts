/**
 * Lock and unlock through the server's public surface. A Locked Board refuses every update from
 * every role, the Owner included: the refusal is reported, the update reaches no other Participant
 * and is never stored. Awareness still flows, and every open tab is told at once.
 */
import { describe, expect, inject, it } from 'vitest'
import { newBoard, serverUrl, TestClient, waitFor } from './harness'
import { delay, restartServer } from './support'

const rect = { kind: 'rectangle' as const, x: 0, y: 0, width: 10, height: 10 }

async function setLocked(ownerSecret: string, locked: boolean): Promise<Response> {
  return fetch(`${serverUrl()}/api/owner/${locked ? 'lock' : 'unlock'}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerSecret}` },
  })
}

function hasLockPush(client: TestClient, locked: boolean): boolean {
  return client.controls.some((message) => message.type === 'lock' && message.locked === locked)
}

function hasRefusal(client: TestClient, reason: string): boolean {
  return client.controls.some((message) => message.type === 'refused' && message.reason === reason)
}

describe('Locking on the server', () => {
  it('reports the locked state in the session message of a new connection', async () => {
    const board = await newBoard()
    const owner = new TestClient(board.ownerSecret)
    try {
      await owner.synced()
      expect((await setLocked(board.ownerSecret, true)).status).toBe(200)

      const editor = new TestClient(board.editSecret)
      const viewer = new TestClient(board.viewSecret)
      try {
        await Promise.all([editor.synced(), viewer.synced()])
        expect(editor.provider.sessionInfo).toMatchObject({ locked: true, owner: false })
        expect(viewer.provider.sessionInfo).toMatchObject({ locked: true, role: 'viewer' })
      } finally {
        editor.close()
        viewer.close()
      }
    } finally {
      owner.close()
    }
  })

  it('reports Owner connections as owner and as editors', async () => {
    const board = await newBoard()
    const owner = new TestClient(board.ownerSecret)
    try {
      await owner.synced()
      expect(owner.provider.sessionInfo).toMatchObject({ role: 'editor', owner: true, locked: false })
    } finally {
      owner.close()
    }
  })

  it('pushes lock and unlock to every connected tab at once', async () => {
    const board = await newBoard()
    const owner = new TestClient(board.ownerSecret)
    const editor = new TestClient(board.editSecret)
    const viewer = new TestClient(board.viewSecret)
    try {
      await Promise.all([owner.synced(), editor.synced(), viewer.synced()])

      expect((await setLocked(board.ownerSecret, true)).status).toBe(200)
      await waitFor(
        () => [owner, editor, viewer].every((client) => hasLockPush(client, true)),
        10_000,
        'lock was not pushed to every tab',
      )

      expect((await setLocked(board.ownerSecret, false)).status).toBe(200)
      await waitFor(
        () => [owner, editor, viewer].every((client) => hasLockPush(client, false)),
        10_000,
        'unlock was not pushed to every tab',
      )
    } finally {
      owner.close()
      editor.close()
      viewer.close()
    }
  })

  it('refuses Editor and Owner updates with reason locked, and no other Participant sees them', async () => {
    const board = await newBoard()
    const owner = new TestClient(board.ownerSecret)
    const editor = new TestClient(board.editSecret)
    const other = new TestClient(board.editSecret)
    try {
      await Promise.all([owner.synced(), editor.synced(), other.synced()])
      expect((await setLocked(board.ownerSecret, true)).status).toBe(200)
      await waitFor(() => hasLockPush(editor, true), 10_000, 'lock not pushed')

      editor.model.createShape({ ...rect, x: 1 })
      owner.model.createShape({ ...rect, x: 2 })

      await waitFor(() => hasRefusal(editor, 'locked'), 10_000, 'editor update was not refused')
      await waitFor(() => hasRefusal(owner, 'locked'), 10_000, 'owner update was not refused')
      await delay(300)
      expect(other.model.getShapes()).toHaveLength(0)
      expect(other.controls.some((message) => message.type === 'refused')).toBe(false)
    } finally {
      owner.close()
      editor.close()
      other.close()
    }
  })

  it('never stores a refused update: after a restart a Locked Board holds only what was saved before the lock', async () => {
    const board = await newBoard()
    const editor = new TestClient(board.editSecret)
    const owner = new TestClient(board.ownerSecret)
    await Promise.all([editor.synced(), owner.synced()])
    editor.model.createShape({ ...rect, x: 1 })
    await delay(300)
    expect((await setLocked(board.ownerSecret, true)).status).toBe(200)
    await waitFor(() => hasLockPush(editor, true), 10_000, 'lock not pushed')
    editor.model.createShape({ ...rect, x: 2 })
    owner.model.createShape({ ...rect, x: 3 })
    await waitFor(() => hasRefusal(owner, 'locked'), 10_000, 'owner update was not refused')
    editor.close()
    owner.close()
    await delay(500)

    await restartServer(inject('stateFile'))

    const reader = new TestClient(board.editSecret)
    try {
      await reader.synced()
      await waitFor(() => reader.model.getShapes().length === 1, 10_000, 'stored Shapes did not reload')
      await delay(200)
      expect(reader.model.getShapes().map((shape) => shape.x)).toEqual([1])
      expect(reader.provider.sessionInfo?.locked).toBe(true)
    } finally {
      reader.close()
    }
  })

  it('relays awareness on a Locked Board', async () => {
    const board = await newBoard()
    const owner = new TestClient(board.ownerSecret)
    const editor = new TestClient(board.editSecret)
    try {
      await Promise.all([owner.synced(), editor.synced()])
      expect((await setLocked(board.ownerSecret, true)).status).toBe(200)
      await waitFor(() => hasLockPush(editor, true), 10_000, 'lock not pushed')

      editor.provider.awareness.setLocalState({ name: 'Ada', colour: '#17a2b8', role: 'editor', cursor: { x: 1, y: 2 }, selection: [] })
      await waitFor(
        () =>
          [...owner.provider.awareness.getStates().values()].some(
            (state) => (state as { name?: string }).name === 'Ada',
          ),
        10_000,
        'awareness did not reach the owner on a locked board',
      )
    } finally {
      owner.close()
      editor.close()
    }
  })

  it('lets Editors change the Board again after unlock, while Viewers stay refused', async () => {
    const board = await newBoard()
    const owner = new TestClient(board.ownerSecret)
    const editor = new TestClient(board.editSecret)
    const viewer = new TestClient(board.viewSecret)
    const reader = new TestClient(board.editSecret)
    try {
      await Promise.all([owner.synced(), editor.synced(), viewer.synced()])
      await setLocked(board.ownerSecret, true)
      await waitFor(() => hasLockPush(editor, true), 10_000, 'lock not pushed')
      await setLocked(board.ownerSecret, false)
      await waitFor(() => hasLockPush(editor, false), 10_000, 'unlock not pushed')

      editor.model.createShape({ ...rect, x: 7 })
      viewer.model.createShape({ ...rect, x: 8 })
      await waitFor(() => hasRefusal(viewer, 'viewer'), 10_000, 'viewer update was not refused')
      await waitFor(() => owner.model.getShapes().length === 1, 10_000, 'editor update did not arrive')
      expect(owner.model.getShapes().map((shape) => shape.x)).toEqual([7])
      expect(hasRefusal(editor, 'locked')).toBe(false)

      await reader.synced()
      expect(reader.provider.sessionInfo?.locked).toBe(false)
    } finally {
      owner.close()
      editor.close()
      viewer.close()
      reader.close()
    }
  })
})
