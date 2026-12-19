import { useSyncExternalStore } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { nextPreference, setThemePreference, subscribeTheme, themePreference, type ThemePreference } from '../theme'
import './ThemeToggle.css'

const LABELS: Record<ThemePreference, string> = {
  system: 'Theme: same as system',
  light: 'Theme: light',
  dark: 'Theme: dark',
}

const ICONS = { system: Monitor, light: Sun, dark: Moon } as const

/** One button that cycles the theme: same as system, light, dark. The choice is kept in this browser. */
export function ThemeToggle({ className = '' }: { readonly className?: string }) {
  const preference = useSyncExternalStore(subscribeTheme, themePreference)
  const next = nextPreference(preference)
  const Icon = ICONS[preference]
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      data-testid="theme-toggle"
      data-preference={preference}
      aria-label={`${LABELS[preference]}. Switch to ${next === 'system' ? 'system' : next}`}
      title={`${LABELS[preference]} (click for ${next === 'system' ? 'system' : next})`}
      onClick={() => setThemePreference(next)}
    >
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}
