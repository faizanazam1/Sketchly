const DEFAULT_API_URL = 'http://localhost:8000'

/** Base URL of the Sketchly backend, from VITE_API_URL at build or dev time. */
export function apiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL
  return configured && configured.length > 0 ? configured : DEFAULT_API_URL
}
