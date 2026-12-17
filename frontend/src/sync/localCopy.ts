import { IndexeddbPersistence } from 'y-indexeddb'
import type * as Y from 'yjs'

/**
 * Local copies of Boards, one IndexedDB database per Board.
 *
 * Everything is keyed by sha256(link secret) in hex. The raw secret never appears in a database
 * name. The registry (in localStorage) maps that hash to the link secret, the boardId once known,
 * and, for the creator, the Owner secret.
 */

export interface RegistryEntry {
  readonly secret: string
  readonly boardId?: string
  readonly ownerSecret?: string
}

/** An open local copy: its persistence is attached to the Y.Doc it was opened with. */
export interface LocalCopy {
  /** Resolves once the stored state has been loaded into the document. */
  readonly whenLoaded: Promise<void>
  /** Stop persisting. The stored data stays in IndexedDB. */
  close(): void
}

const REGISTRY_KEY = 'sketchly.localCopies'
const DATABASE_PREFIX = 'sketchly-board-'
const openCopies = new Map<string, IndexeddbPersistence>()

export async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function readRegistry(): Record<string, RegistryEntry> {
  const raw = localStorage.getItem(REGISTRY_KEY)
  if (raw === null) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, RegistryEntry>) : {}
  } catch {
    return {}
  }
}

function writeRegistry(registry: Record<string, RegistryEntry>): void {
  localStorage.setItem(REGISTRY_KEY, JSON.stringify(registry))
}

async function updateEntry(secret: string, patch: Partial<Omit<RegistryEntry, 'secret'>>): Promise<void> {
  const hash = await hashSecret(secret)
  const registry = readRegistry()
  registry[hash] = { ...(registry[hash] ?? { secret }), ...patch, secret }
  writeRegistry(registry)
}

/** True once the Board has been reached from this browser (its boardId is known). */
export async function has(secret: string): Promise<boolean> {
  const entry = readRegistry()[await hashSecret(secret)]
  return entry?.boardId !== undefined
}

/** The Owner secret remembered for a Board this browser created, if any. */
export async function getOwnerSecret(secret: string): Promise<string | undefined> {
  return readRegistry()[await hashSecret(secret)]?.ownerSecret
}

/** Remember the Owner secret of a Board this browser just created. */
export async function recordOwnerSecret(secret: string, ownerSecret: string): Promise<void> {
  await updateEntry(secret, { ownerSecret })
}

/** Remember the boardId once the server has confirmed the session. */
export async function setBoardId(secret: string, boardId: string): Promise<void> {
  await updateEntry(secret, { boardId })
}

/**
 * Attach IndexedDB persistence for the Board behind `secret` to `doc`. Creates the database if
 * it does not exist yet; stored updates are applied to `doc` before `whenLoaded` resolves.
 */
export async function open(secret: string, doc: Y.Doc): Promise<LocalCopy> {
  const hash = await hashSecret(secret)
  const existing = openCopies.get(hash)
  if (existing) await existing.destroy()
  const persistence = new IndexeddbPersistence(DATABASE_PREFIX + hash, doc)
  openCopies.set(hash, persistence)
  return {
    whenLoaded: persistence.whenSynced.then(() => undefined),
    close: () => {
      if (openCopies.get(hash) === persistence) openCopies.delete(hash)
      void persistence.destroy()
    },
  }
}

/** Delete the local copy and its registry entry. Used when a Board's local copy is discarded. */
export async function remove(secret: string): Promise<void> {
  const hash = await hashSecret(secret)
  const open = openCopies.get(hash)
  if (open) {
    openCopies.delete(hash)
    await open.destroy()
  }
  await deleteDatabase(DATABASE_PREFIX + hash)
  const registry = readRegistry()
  delete registry[hash]
  writeRegistry(registry)
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => resolve()
  })
}
