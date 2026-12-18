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
  /** The Edit and View link secrets, when this browser created the Board (or has learned them). */
  readonly editSecret?: string
  readonly viewSecret?: string
  /** The role the server last reported for this link. Lets a Viewer stay read-only while offline. */
  readonly role?: 'editor' | 'viewer'
}

/** The link secrets this browser knows for a Board, from any of its links. */
export interface KnownLinks {
  readonly editSecret?: string
  readonly viewSecret?: string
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

/** Remember the role the server reported for this link. */
export async function setRole(secret: string, role: 'editor' | 'viewer'): Promise<void> {
  await updateEntry(secret, { role })
}

/** The role last reported for this link from this browser, if any. */
export async function getRole(secret: string): Promise<'editor' | 'viewer' | undefined> {
  return readRegistry()[await hashSecret(secret)]?.role
}

/**
 * Remember the Edit and View secrets (and the Owner secret) of a Board this browser created, under
 * each of its three secrets, so the link buttons still work after a reload.
 */
export async function recordLinkSecrets(links: {
  readonly editSecret: string
  readonly viewSecret: string
  readonly ownerSecret: string
}): Promise<void> {
  const known = { editSecret: links.editSecret, viewSecret: links.viewSecret }
  for (const secret of [links.editSecret, links.viewSecret, links.ownerSecret]) {
    await updateEntry(secret, { ...known, ownerSecret: links.ownerSecret })
  }
}

/** The Edit and View secrets this browser knows for the Board behind `secret`. */
export async function getKnownLinks(secret: string): Promise<KnownLinks> {
  const entry = readRegistry()[await hashSecret(secret)]
  return { editSecret: entry?.editSecret, viewSecret: entry?.viewSecret }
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

/**
 * Record a link the Owner replaced. Every registry entry of this Board (they all carry the Owner
 * secret) learns the new secret, and the new secret gets its own entry, so the link buttons offer it.
 */
export async function replaceLinkSecret(
  ownerSecret: string,
  link: 'edit' | 'view',
  newSecret: string,
): Promise<void> {
  const registry = readRegistry()
  const ownerEntry = registry[await hashSecret(ownerSecret)]
  const links: { editSecret?: string; viewSecret?: string } = {
    editSecret: ownerEntry?.editSecret,
    viewSecret: ownerEntry?.viewSecret,
  }
  if (link === 'edit') links.editSecret = newSecret
  else links.viewSecret = newSecret
  for (const [hash, entry] of Object.entries(registry)) {
    if (entry.ownerSecret === ownerSecret) registry[hash] = { ...entry, ...links }
  }
  const newHash = await hashSecret(newSecret)
  registry[newHash] = { ...(registry[newHash] ?? {}), secret: newSecret, ownerSecret, ...links }
  writeRegistry(registry)
}

/**
 * Remove every local copy and registry entry of the Board behind `secret`: this link's and, when this
 * browser knows them, the Edit, View and Owner links'. Used when the Board is deleted.
 */
export async function removeBoard(secret: string): Promise<void> {
  const entry = readRegistry()[await hashSecret(secret)]
  const secrets = new Set(
    [secret, entry?.editSecret, entry?.viewSecret, entry?.ownerSecret].filter(
      (value): value is string => typeof value === 'string',
    ),
  )
  for (const linkSecret of secrets) await remove(linkSecret)
}

/**
 * Empty the local copy of the Board behind `secret`, keeping its registry entry. The copy is cleared
 * in place rather than deleted: deleting a database waits for every other tab that still has it open,
 * and a new copy has to open straight away. Any persistence still open for the Board is closed first.
 */
export async function clearData(secret: string): Promise<void> {
  const hash = await hashSecret(secret)
  const open = openCopies.get(hash)
  if (open) {
    openCopies.delete(hash)
    await open.destroy()
  }
  await emptyDatabase(DATABASE_PREFIX + hash)
}

function emptyDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Opening without a version never creates a database here: an upgrade that is aborted leaves nothing behind.
    const request = indexedDB.open(name)
    request.onupgradeneeded = () => request.transaction?.abort()
    request.onerror = () => {
      if (request.error?.name === 'AbortError') resolve()
      else reject(request.error)
    }
    request.onsuccess = () => {
      const db = request.result
      const stores = ['updates', 'custom'].filter((store) => db.objectStoreNames.contains(store))
      if (stores.length === 0) {
        db.close()
        resolve()
        return
      }
      const transaction = db.transaction(stores, 'readwrite')
      for (const store of stores) transaction.objectStore(store).clear()
      transaction.oncomplete = () => {
        db.close()
        resolve()
      }
      transaction.onerror = () => {
        db.close()
        reject(transaction.error)
      }
      transaction.onabort = () => {
        db.close()
        reject(transaction.error)
      }
    }
  })
}

/** Delete the local copy and its registry entry. Used when the Board is gone or its link is dead. */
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
