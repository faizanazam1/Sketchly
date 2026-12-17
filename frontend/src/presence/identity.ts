/** The Participant's display name and colour, remembered in this browser. */
export interface Identity {
  readonly name: string
  readonly colour: string
}

export const IDENTITY_STORAGE_KEY = 'sketchly.identity'
export const MAX_NAME_LENGTH = 40

/** Colours assigned to Participants. Each tab draws one at random when it first gets an identity. */
export const PALETTE: readonly string[] = [
  '#e4572e',
  '#17a2b8',
  '#76b041',
  '#f2a900',
  '#7b4fb3',
  '#e84393',
  '#0077b6',
  '#ff7f11',
  '#2a9d8f',
  '#8338ec',
]

export function pickColour(random: () => number = Math.random): string {
  const index = Math.min(PALETTE.length - 1, Math.floor(random() * PALETTE.length))
  return PALETTE[index] ?? PALETTE[0] ?? '#000000'
}

/** Trimmed name, or null when it is empty or too long. */
export function normaliseName(raw: string): string | null {
  const name = raw.trim()
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null
  return name
}

/** The stored identity, or null when none is stored or the stored value is not valid. */
export function loadIdentity(storage: Storage = localStorage): Identity | null {
  let raw: string | null
  try {
    raw = storage.getItem(IDENTITY_STORAGE_KEY)
  } catch {
    return null
  }
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { name, colour } = parsed as Record<string, unknown>
    if (typeof name !== 'string' || typeof colour !== 'string') return null
    const normalised = normaliseName(name)
    if (normalised === null || !PALETTE.includes(colour)) return null
    return { name: normalised, colour }
  } catch {
    return null
  }
}

export function saveIdentity(identity: Identity, storage: Storage = localStorage): void {
  storage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(identity))
}
