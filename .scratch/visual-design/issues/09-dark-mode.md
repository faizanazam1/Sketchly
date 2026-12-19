# 09: Dark mode

Status: done (built by the lead directly)

## What to build

A dark theme with a switch, using a display filter on the Board so stored colours never change (option 1 of the
discussion), and a theme choice when exporting.

## Acceptance criteria

- [x] A theme switch in the Board header and on the home page cycles same-as-system, light and dark; the choice is kept per browser, and "system" follows the device, live.
- [x] No light flash on load in dark mode (theme set in `index.html` before first paint).
- [x] The interface uses dark tokens; the Board canvas, text box and colour swatches are shown through `invert(93%) hue-rotate(180deg)`; stored Shape colours are unchanged.
- [x] The Export menu offers Light or Dark, starting at the theme on screen; a dark PNG matches the screen's colours; a light one keeps the stored colours.
- [x] Unit tests (`src/theme.test.ts`) and e2e tests (`e2e/theme.spec.ts`); typecheck, lint, unit and the full e2e suite pass.
