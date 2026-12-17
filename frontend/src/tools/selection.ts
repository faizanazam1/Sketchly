/**
 * The local selection of this Participant. It is UI state only, never written to the Board.
 * Presence publishes it to other Participants later.
 */
export class Selection {
  private readonly ids = new Set<string>()
  private readonly listeners = new Set<() => void>()

  /** Selected Shape IDs in the order they were selected. */
  list(): string[] {
    return [...this.ids]
  }

  has(id: string): boolean {
    return this.ids.has(id)
  }

  get size(): number {
    return this.ids.size
  }

  /** Replace the whole selection. */
  set(ids: Iterable<string>): void {
    const next = [...new Set(ids)]
    this.ids.clear()
    for (const id of next) this.ids.add(id)
    this.notify()
  }

  toggle(id: string): void {
    if (this.ids.has(id)) this.ids.delete(id)
    else this.ids.add(id)
    this.notify()
  }

  /** Keep only the IDs for which `keep` returns true (for example, Shapes still on the Board). */
  retain(keep: (id: string) => boolean): void {
    const removed = [...this.ids].filter((id) => !keep(id))
    if (removed.length === 0) return
    for (const id of removed) this.ids.delete(id)
    this.notify()
  }

  clear(): void {
    this.set([])
  }

  /** Register a change listener; returns the function that removes it. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }
}
