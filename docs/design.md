# Design

## Direction

Modern but quiet: the Board is the page, and the controls float lightly over it. Simple and natural first.

- One type family (Plus Jakarta Sans, self-hosted), warm neutral greys, one teal accent with a single teal-to-blue gradient, hairline borders, generous radii.
- Soft neutral shadows on floating things only: the dock, the style pill, popovers, dialogs, toasts.
- Simple line icons (lucide-react, pinned exactly, 18 px, stroke width 1.75).
- Short hover and press transitions (`--duration`). No gradients on controls, glass, blur, glow or emoji.
- No dark mode.

The source of truth for the direction, tokens and Board layout is `.scratch/visual-design/spec.md`.

## Tokens

Defined once in `frontend/src/styles/tokens.css`. Every colour, size and radius in the app's CSS uses them.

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
tool is an accent-gradient tile with a white icon (`.tool-button`). Icon-only buttons keep an `aria-label` and show the
name and shortcut as a `title`, for example "Rectangle (R)".

## Shared pieces

- `ui/Brand.tsx`: the mark and wordmark, `small` for headers and `large` for the home page.
- `ui/Notice.tsx`: info, warning and danger notices.
- `ui/Modal.tsx`: modal dialogs.
- `pages/CenteredPage.tsx`: the waking-up, not-found and Board-full pages.

## Where styles live

Plain CSS files next to their components, using tokens only. Inline `style={{…}}` is kept only for values
computed at runtime (positions, Participant colours, Shape and swatch colours).

## Connection status

The header shows the connection chip only while something is off: amber and pulsing while connecting, red while
offline. While connected it stays in the page as a visually hidden live status, for screen readers and tests.

## How Shapes are drawn

`frontend/src/canvas/paint.ts` draws every Shape for the Board and the PNG export; `frontend/src/export/svg.ts`
mirrors it for SVG.

- Rectangles have soft corners: radius `min(8, width / 4, height / 4)`, drawn with `roundRect`.
- Arrows have a slightly narrower head (half-angle π/7). Its corners are softened with a thin round-joined outline,
  and the shaft is round-capped and stops inside the head.
- Sticky notes are cards with a 6-unit radius and a two-layer soft shadow, with no outline. The shadow reaches
  `STICKY_SHADOW_REACH` units past the card, and the painted bounds include it.
- Freehand strokes are drawn by perfect-freehand with a sine pressure ease and round caps. The outline is drawn
  as smooth quadratic curves (`outlinePathData`) instead of straight segments.
- Diamond, triangle, hexagon, star, cloud and heart are unit-square outlines in `board/geoShapes.ts`, scaled to
  the Shape's box and drawn with round joins. The same outline drives painting, SVG export, hit testing and where
  a bound arrow leaves the Shape.
- Arrowheads follow the arrow's `arrowheads`: none, one at the end, or one at each end.
- While a Shape is being drawn, its draft is painted exactly as it will be committed, in the chosen style, with no
  placeholder box. The freehand draft always reaches the pointer: perfect-freehand runs with `last: true`, so its
  streamlining does not trail behind mid-stroke.
- Board text uses `BOARD_FONT_FAMILY` (`canvas/textLayout.ts`), the interface font. The canvas repaints once the
  font has loaded.

## Style panel and colours

The style panel sits above the tool dock while Shapes are selected, and also while a drawing tool is active; then
it sets the style of the next Shapes. Each palette shows a quick row (the original six colours, so stored Boards and
tests keep their values) and a "More colours" swatch. That swatch opens a popover with the full palette (12 stroke,
12 fill plus none, 8 sticky colours), a hex field and the system colour picker. The system picker commits once, when
it closes. A custom colour not in the quick row is shown on the "More colours" swatch, pressed. Fill is hidden for
kinds that have none (text, sticky, freehand, arrow); arrows add an Arrowheads choice.

## Waiting for the server

The free backend sleeps when idle and takes about half a minute to wake. While it does, the home page and a Board
with no local copy show a full-page loading screen (`ui/ServerLoading.tsx`) instead of a status chip: the large
mark, a rectangle, arrow and ellipse that draw themselves in a slow loop on the dot grid, a message and an eased
progress line. The message moves from "Connecting…" to "Waking up the server…" after 2.5 s and to "Still waking
up…" after 45 s. The progress line is an estimate from elapsed time and never completes on its own. The home page
shows the screen only if the server has not answered within 350 ms, so a warm server opens the page with no flash.
Reduced motion shows the doodle finished and still. There is no backend status indicator once the server is up.

## Dark mode

A sun/moon/monitor button (`ui/ThemeToggle.tsx`) in the Board header and the home page's corner cycles the theme:
same as system, light, dark. The choice is per browser (`localStorage` key `sketchly.theme`; "system" stores
nothing) and never part of a Board, so each Participant sees a Board in their own theme. `index.html` sets
`data-theme` on the document before first paint, so a dark page never flashes light; `theme.ts` keeps it up to date
and follows the system while the choice is "system".

- **Interface:** `:root[data-theme='dark']` in `styles/tokens.css` overrides the colour and shadow tokens: warm
  near-blacks, a lighter teal accent, the same gradient.
- **Board:** the canvas always paints light-theme colours (the `--canvas-*` tokens) and, in dark mode, is shown
  through `--canvas-filter: invert(93%) hue-rotate(180deg)`. Stored Shape colours never change. The text box over a
  Shape and the colour swatches use the same filter, so a swatch shows its colour as the Board shows it. Remote
  cursors are on the canvas and go through it too.
- **Export:** the Export menu has a Theme choice, starting at the theme on screen. Dark maps every Shape colour
  through `toDarkColor` (the same filter, in sRGB, as browsers apply it) on a `#121212` background, so a dark export
  matches the screen (checked in `e2e/theme.spec.ts` to within 4 levels a channel). Light exports the stored colours.
