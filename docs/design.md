# Design

## Direction

Modern but quiet: the Board is the page, and the controls float lightly over it. Simple and natural first.

- One type family (Inter, self-hosted), warm neutral greys, one indigo accent, hairline borders, generous radii.
- Soft neutral shadows on floating things only: the dock, the style pill, popovers, dialogs, toasts.
- Simple line icons (lucide-react, pinned exactly, 18 px, stroke width 1.75).
- Short hover and press transitions (`--duration`). No gradients on controls, glass, blur, glow or emoji.
- No dark mode.

The source of truth for the direction, tokens and Board layout is `.scratch/visual-design/spec.md`.

## Tokens

Defined once in `frontend/src/styles/tokens.css`. Every colour, size and radius in the app's CSS uses them.

| Token | Value | Use |
| --- | --- | --- |
| `--font-sans` | `"Inter Variable", Inter, system-ui, …` (Inter is self-hosted from `@fontsource-variable/inter`) | All UI text |
| `--font-mono` | `ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace` | Links, queue items |
| `--text-xs` / `--text-sm` / `--text-md` / `--text-lg` / `--text-xl` / `--text-display` | 11 / 12 / 14 / 16 / 24 / 44 px | Section labels / small / UI / body / titles / home title |
| `--color-bg` | `#f4f3ef` | Page background around the Board card |
| `--color-surface` | `#ffffff` | The Board card, floating controls, panels, dialogs |
| `--color-surface-muted` | `#f3f2ee` | Hover, segmented-control track |
| `--color-border` / `--color-border-strong` | `#e6e3dd` / `#d6d2ca` | Hairline borders / hovered borders |
| `--color-grid` | `#d3cec5` | The Board's dot grid |
| `--color-text` / `--color-text-muted` | `#1b1a18` / `#6c675f` | Primary / secondary text (AA on surface and bg) |
| `--color-accent` / `--color-accent-hover` / `--color-accent-soft` | `#4f46e5` / `#4338ca` / `#eef0ff` | Active tool, primary button, focus, selection |
| `--color-success` / `--color-warning` / `--color-danger` | `#2f8a4c` / `#a86a00` / `#c2412d` | Status dots, notices, destructive actions |
| `--radius-sm` / `--radius-md` / `--radius-lg` / `--radius-pill` | 8 / 12 / 16 / 999 px | Controls / cards and notices / the Board card and dialogs / chips |
| `--space-1` … `--space-6` | 4 / 8 / 12 / 16 / 24 / 32 px | Spacing scale |
| `--shadow-sm` / `--shadow-md` / `--shadow-popover` | soft neutral shadows (see `tokens.css`) | Resting buttons and cards / small floating cards / the dock, popovers, dialogs |
| `--focus-ring` | 3 px accent ring at 28% | Focused text fields |
| `--control-height` | 36 px (40 px under `@media (pointer: coarse)`) | Buttons, inputs, selects |
| `--duration` | 140 ms (0 ms under `prefers-reduced-motion: reduce`) | Hover, press, open transitions |

Changing a value: change it in `tokens.css`, here and in the spec together, and note the reason. The canvas reads
`--color-accent`, `--color-grid` and `--color-surface` once at start-up (`frontend/src/canvas/palette.ts`); its
fallbacks there must equal the token values.

## Base styles

`frontend/src/styles/base.css` sets the reset, the page font and colour, links, labels, focus and every form
control. Form controls take the page font from these base styles, so no control needs its own `font` rule.
Buttons show focus as a 2 px accent outline with a 2 px offset; text fields show an accent border with
`--focus-ring`.

## Buttons

A plain `<button>` already has the base look: a white control with a hairline border and a faint shadow, with
hover, press and disabled states. Add one variant class when the button's role calls for it:

| Class | Use |
| --- | --- |
| (none) | Most actions: Copy links, Lock, Replace |
| `button-primary` | The one main action of a page or dialog: Create Board, Save, Continue, Settle |
| `button-danger` | A destructive action's entry point: Delete Board in the Owner menu |
| `button-danger button-danger--solid` | The final, confirming step of a destructive action |
| `button-ghost` | Low-emphasis actions inside a bar or menu: Close, Cancel |

A pressed toggle (`aria-pressed="true"`) gets the accent-soft colours automatically. In the tool dock, the active
tool is a solid accent tile with a white icon (`.tool-button`). Icon-only buttons keep an `aria-label` and show the
name and shortcut as a `title`, for example "Rectangle (R)".

## Shared pieces

- `ui/Brand.tsx`: the mark and wordmark, `small` for headers and `large` for the home page.
- `ui/Notice.tsx`: info, warning and danger notices.
- `ui/Modal.tsx`: modal dialogs.
- `pages/CenteredPage.tsx`: the waking-up, not-found and Board-full pages.

## Where styles live

Plain CSS files next to their components, using tokens only. Inline `style={{…}}` is kept only for values
computed at runtime (positions, Participant colours, Shape and swatch colours).
