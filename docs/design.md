# Design

## Direction

Calm and natural, like a well-made notebook. The chrome recedes so the drawing stands out. Nothing flashy.

- One sans-serif type family, warm neutral greys, one accent colour, thin borders, small corner radii.
- Simple line icons (lucide-react, pinned exactly, 18 px, stroke width 1.75).
- Short hover and press transitions. No gradients, glass or blur, no heavy or coloured shadows, no emoji.
- Shadows only on popovers, dialogs and floating panels (`--shadow-popover`).
- No dark mode.

The source of truth for the direction and tokens is `.scratch/visual-design/spec.md`.

## Tokens

Defined once in `frontend/src/styles/tokens.css`. Every colour, size and radius in the app's CSS uses them.

| Token | Value | Use |
| --- | --- | --- |
| `--font-sans` | `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | All UI text |
| `--font-mono` | `ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace` | Links, queue items |
| `--text-sm` / `--text-md` / `--text-lg` / `--text-xl` | 12 / 14 / 16 / 24 px | Labels / UI / body / page titles |
| `--color-bg` | `#f7f6f3` | Page background outside the Board |
| `--color-surface` | `#ffffff` | Bars, panels, dialogs, the Board |
| `--color-surface-muted` | `#f1efeb` | Hover, segmented-control track |
| `--color-border` | `#e3e0da` | 1px borders and dividers |
| `--color-text` | `#1f1d1a` | Primary text |
| `--color-text-muted` | `#6b665e` | Secondary text (passes WCAG AA on surface and bg) |
| `--color-accent` | `#2f5bd3` | Active tool, primary button, focus ring, selection |
| `--color-accent-soft` | `#e8eefc` | Active-tool background |
| `--color-success` / `--color-warning` / `--color-danger` | `#2f8a4c` / `#a86a00` / `#c2412d` | Status dots, notices, destructive actions |
| `--radius-sm` / `--radius-md` / `--radius-lg` | 6 / 8 / 12 px | Controls / panels / dialogs |
| `--space-1` … `--space-6` | 4 / 8 / 12 / 16 / 24 / 32 px | Spacing scale |
| `--shadow-popover` | `0 1px 2px rgb(31 29 26 / 0.06), 0 6px 16px rgb(31 29 26 / 0.08)` | Popovers, dialogs, floating panels |
| `--control-height` | 32 px (40 px under `@media (pointer: coarse)`) | Buttons, inputs, selects |
| `--duration` | 120 ms (0 ms under `prefers-reduced-motion: reduce`) | Hover, press, open transitions |

Changing a value: change it in `tokens.css` and in the table above together, and note the reason.

## Base styles

`frontend/src/styles/base.css` sets the reset, the page font and colour, links, labels, focus rings and every
form control. Form controls take the page font from these base styles, so no control needs its own `font` rule.
`:focus-visible` is a 2 px accent outline with a 2 px offset everywhere.

## Buttons

A plain `<button>` already has the base look: a bordered, light control with hover, press and disabled states.
Add one variant class when the button's role calls for it:

| Class | Use |
| --- | --- |
| (none) | Most actions: Copy links, Export, Lock |
| `button-primary` | The one main action of a dialog or form: Create Board, Save, Continue |
| `button-danger` | Destructive actions: Delete Board |
| `button-ghost` | Low-emphasis actions inside a bar or menu: Close, Cancel |

A pressed toggle (`aria-pressed="true"`) gets the accent-soft background and accent border automatically.
Icon-only buttons keep an `aria-label` and show the name and shortcut as a `title`, for example "Rectangle (R)".

## Icons

Icons come from `lucide-react`, pinned to an exact version in `frontend/package.json`. Use them at 18 px with
stroke width 1.75. No other UI library or CSS framework is used.

## Where styles live

Plain CSS files next to their components, using tokens only. Inline `style={{…}}` is kept only for values
computed at runtime (positions, Participant colours, Shape and swatch colours).
