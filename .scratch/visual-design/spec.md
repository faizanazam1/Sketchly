# Visual design

## Problem

Sketchly works, but its interface is almost unstyled: browser-default buttons and selects, a serif font in some rows and a sans-serif font in others, a toolbar spread over four loose rows, and a bare home page. It should look good without drawing attention to itself.

## Direction

Modern but quiet, in the way current whiteboard tools look: the Board is the page, and the controls float lightly
over it. Simple and natural still come first.

- **Do:** one modern type family (Plus Jakarta Sans), warm neutral greys, one teal accent with a single teal-to-blue gradient, hairline borders, generous corner
  radii, soft neutral shadows on floating things, simple line icons, short hover and press transitions.
- **Don't:** gradients on controls, glass or blur effects, coloured or heavy shadows, glowing effects, bouncy or
  long animations, emoji, decorative illustrations, more than one accent colour.

## Design tokens

Every colour, size and radius in the app's CSS comes from these custom properties, defined once in
`frontend/src/styles/tokens.css`. Record any change here and in `docs/design.md`.

| Token | Value | Use |
| --- | --- | --- |
| `--font-sans` | `"Plus Jakarta Sans Variable", system-ui, …` (self-hosted from `@fontsource-variable/plus-jakarta-sans`) | All UI text, and Board text (canvas, text box, SVG export) |
| `--font-mono` | `ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace` | Links, queue items |
| `--text-xs` / `--text-sm` / `--text-md` / `--text-lg` / `--text-xl` / `--text-display` | 11 / 12 / 14 / 16 / 24 / 44 px | Section labels / small / UI / body / titles / home title |
| `--color-bg` | `#f4f3ef` | Page background around the Board card |
| `--color-surface` | `#ffffff` | The Board card, floating controls, panels, dialogs |
| `--color-surface-muted` | `#f3f2ee` | Hover, segmented-control track |
| `--color-border` / `--color-border-strong` | `#e6e3dd` / `#d6d2ca` | Hairline borders / hovered borders |
| `--color-grid` | `#d3cec5` | The Board's dot grid |
| `--color-text` / `--color-text-muted` | `#1b1a18` / `#6c675f` | Primary / secondary text (AA on surface and bg) |
| `--color-accent` / `--color-accent-hover` / `--color-accent-soft` | `#0e7490` / `#155e75` / `#e4f4f5` | Focus, selection, links, pressed toggles |
| `--gradient-accent` / `--gradient-accent-hover` | `linear-gradient(135deg, #0e7f74, #2563eb)` / `#0b6b62 → #1d4ed8` | Only the brand mark, primary buttons and the active tool |
| `--color-success` / `--color-warning` / `--color-danger` | `#2f8a4c` / `#a86a00` / `#c2412d` | Status dots, notices, destructive actions |
| `--radius-sm` / `--radius-md` / `--radius-lg` / `--radius-pill` | 8 / 12 / 16 / 999 px | Controls / cards and notices / the Board card and dialogs / chips |
| `--space-1` … `--space-6` | 4 / 8 / 12 / 16 / 24 / 32 px | Spacing scale |
| `--shadow-sm` / `--shadow-md` / `--shadow-popover` | soft neutral shadows (see `tokens.css`) | Resting buttons and cards / small floating cards / the dock, popovers, dialogs |
| `--focus-ring` | 3 px accent ring at 28% | Focused text fields |
| `--control-height` | 36 px (40 px under `@media (pointer: coarse)`) | Buttons, inputs, selects |
| `--duration` | 140 ms (0 ms under `prefers-reduced-motion: reduce`) | Hover, press, open transitions |

## Layout of the Board page

```text
 [■ Sketchly] (● Offline…, only when not connected) [🔗 Copy Edit link] [👁 Copy View link] [Owner ⌄]   header, 60 px, no bar
╭──────────────────────────────────────────────────────────────────────────────────────────╮
│                         ( notices, top centre, when present )                ╭ People ╮ │
│                                                                              │ ● You  │ │
│                    Board canvas: a white card with a faint dot grid          ╰────────╯ │
│                                                                                          │
│              ╭ STROKE ●●●●●● FILL ●●●●●● WIDTH [1|2|4|8]  ⧉ ⧉ ╮   style pill, only while   │
│              ╰───────────────────────────────────────────────╯   something is selected    │
│                    ╭ [↖] □ ○ ✎ T ▢ ↗ │ ↶ ↷ 🗑 │ ⤓ Export ⌄ ╮   tool dock                   │
╰──────────────────────────────────────────────────────────────────────────────────────────╯
                                                                   [Owner link toast, bottom right, once]
```

- The header sits on the page background with a fixed height, and the Board card has a fixed inset, so the
  canvas never moves after the page connects.
- The dock, the style pill, the notices, the People card and the Owner link toast float over the card. They stay
  out of its top-left area, where people (and the e2e tests) usually start drawing.
- Under 720 px the wordmark shows the mark only, the link buttons show icons only, and the dock and style pill
  scroll sideways.

## Constraints for every ticket

- Behaviour does not change. Only appearance and arrangement do.
- Every existing `data-testid` and accessible name (button names, labels, headings) is kept, on an element of the same role. Icon-only buttons keep their current name through `aria-label` and show it, with the keyboard shortcut, as a `title` tooltip (for example "Rectangle (R)").
- Existing e2e assertions are not weakened or removed. If a control moves into a popover, a spec may add one step that opens the popover; nothing else in the spec changes.
- Exports (PNG and SVG) look exactly as before: no grid, no UI colours.
- Text and icons meet WCAG AA contrast. Every interactive element has a visible `:focus-visible` ring (2px accent outline, 2px offset). Hit targets are at least 32 px, 40 px on coarse pointers.
- Icons come from `lucide-react`, pinned to an exact version, 18 px, stroke width 1.75. The only other UI dependency is the self-hosted Plus Jakarta Sans font (`@fontsource-variable/plus-jakarta-sans`). No UI library or CSS framework.
- Styles live in plain CSS files next to their components, using the tokens; inline `style={{…}}` is removed except for values computed at runtime (positions, Participant colours).
- No dark mode in this work.

## Decisions made during the build

- The Owner link dialog, shown right after Create Board, stays a non-blocking card (no backdrop or focus trap): a backdrop would stop people drawing before they dismiss it, which changes behaviour. (Ticket 03.)
- Notices float over the top of the canvas, as before, instead of sitting in flow: in flow they would move the canvas whenever one appears. (Ticket 03.)
- The modern refresh (ticket 06) replaced the two full-width bars with a borderless header, an inset Board card, a floating tool dock and a contextual style pill; the Owner link card became a toast at the bottom right.

## Out of scope

Dark mode, theming, new features, changes to what the canvas draws other than ticket 05, marketing pages.
