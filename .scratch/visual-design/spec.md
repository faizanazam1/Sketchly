# Visual design

## Problem

Sketchly works, but its interface is almost unstyled: browser-default buttons and selects, a serif font in some rows and a sans-serif font in others, a toolbar spread over four loose rows, and a bare home page. It should look good without drawing attention to itself.

## Direction

Calm and natural, like a well-made notebook. The chrome recedes so the drawing stands out. Nothing flashy.

- **Do:** one sans-serif type family, warm neutral greys, one accent colour, thin borders, small corner radii, generous but compact spacing, simple line icons, short hover and press transitions.
- **Don't:** gradients, glass or blur effects, heavy or coloured shadows, glowing focus rings, bouncy or long animations, emoji, decorative illustrations, more than one accent colour.

## Design tokens

Every colour, size and radius in the app's CSS comes from these custom properties (defined once, in ticket 01). Values may be tuned by ±1 step if contrast or balance needs it; record any change in `docs/design.md`.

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
| `--color-text-muted` | `#6b665e` | Secondary text (must pass WCAG AA on surface and bg) |
| `--color-accent` | `#2f5bd3` | Active tool, primary button, focus ring, selection |
| `--color-accent-soft` | `#e8eefc` | Active-tool background |
| `--color-success` / `--color-warning` / `--color-danger` | `#2f8a4c` / `#a86a00` / `#c2412d` | Status dots, notices, destructive actions |
| `--radius-sm` / `--radius-md` / `--radius-lg` | 6 / 8 / 12 px | Controls / panels / dialogs |
| `--space-1` … `--space-6` | 4 / 8 / 12 / 16 / 24 / 32 px | Spacing scale |
| `--shadow-popover` | `0 1px 2px rgb(31 29 26 / 0.06), 0 6px 16px rgb(31 29 26 / 0.08)` | Popovers, dialogs, floating panels only |
| `--control-height` | 32 px (40 px under `@media (pointer: coarse)`) | Buttons, inputs, selects |
| `--duration` | 120 ms (0 ms under `prefers-reduced-motion: reduce`) | Hover, press, open transitions |

## Layout of the Board page

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Sketchly  ● Connected        [Copy Edit link] [Copy View link] [Owner ▾] │  header (fixed height)
├──────────────────────────────────────────────────────────────────────┤
│ [↖][▭][◯][✎][T][▢][→] │ [↶][↷][🗑] │ stroke ●●●● fill ●●● width ▭ │ [Export ▾] │  tool bar (fixed height)
├──────────────────────────────────────────────────────────────────────┤
│ notices (in flow, only when present)                                 │
├──────────────────────────────────────────────────────────────────────┤
│                                                       ┌ People ┐     │
│                     Board canvas (fills the rest)     │ ● You  │     │
│                                                       └────────┘     │
└──────────────────────────────────────────────────────────────────────┘
```

- Header and tool bar are in normal flow above the canvas, with fixed heights, so the canvas never moves after the page connects (see the flake fixed in ticket 18 of `sketchly-whiteboard`). Nothing new may float over the canvas, except popovers opened by a click and the existing People panel at the top right.
- Under 720 px wide, the tool bar scrolls horizontally rather than wrapping, and the header's link buttons show icons only (accessible names unchanged).

## Constraints for every ticket

- Behaviour does not change. Only appearance and arrangement do.
- Every existing `data-testid` and accessible name (button names, labels, headings) is kept, on an element of the same role. Icon-only buttons keep their current name through `aria-label` and show it, with the keyboard shortcut, as a `title` tooltip (for example "Rectangle (R)").
- Existing e2e assertions are not weakened or removed. If a control moves into a popover, a spec may add one step that opens the popover; nothing else in the spec changes.
- Exports (PNG and SVG) look exactly as before: no grid, no UI colours.
- Text and icons meet WCAG AA contrast. Every interactive element has a visible `:focus-visible` ring (2px accent outline, 2px offset). Hit targets are at least 32 px, 40 px on coarse pointers.
- Icons come from `lucide-react`, pinned to an exact version, 18 px, stroke width 1.75. No other UI library or CSS framework.
- Styles live in plain CSS files next to their components, using the tokens; inline `style={{…}}` is removed except for values computed at runtime (positions, Participant colours).
- No dark mode in this work.

## Decisions made during the build

- The Owner link dialog, shown right after Create Board, stays a non-blocking card (no backdrop or focus trap): a backdrop would stop people drawing before they dismiss it, which changes behaviour. (Ticket 03.)
- Notices float over the top of the canvas, as before, instead of sitting in flow: in flow they would move the canvas whenever one appears. (Ticket 03.)

## Out of scope

Dark mode, theming, new features, changes to what the canvas draws other than ticket 05, marketing pages.
