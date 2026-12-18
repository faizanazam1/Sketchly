# 04: Conflict lab

**What to build:** Style the /lab page with the shared look. A page header with the title, a one-line explanation, the Participant count, and the "Random edits" and "Settle" buttons (Settle primary). The network controls (delay, drop rate, reordering) as a compact labelled group. Each simulated Participant as a card: its name, an online toggle styled as a switch, its Shape count and fingerprint in `--font-mono`, and its board with the shared tool bar. The convergence verdict as a badge (success when converged, warning otherwise). The queued messages as a tidy monospace list with a count. Cards sit in a responsive grid that shows two to five Participants without horizontal page scrolling at 1440 px.

**Blocked by:** 02 (Board header and tool bar)

**Status:** ready-for-agent

- [x] The lab matches the description at 1440×900 with 2 and 5 Participants, checked in screenshots
- [x] Every lab `data-testid` and accessible name is kept; the lab still makes no network requests
- [x] All tests pass; existing assertions unchanged

## Comments

- Header now holds the title, a Participant count pill, a one-line intro, and the Random edits, Settle (primary) and Pause network buttons on one row. The Setup card keeps the Participants and Seed fields and the network group.
- Network group is a 5-column grid (2 columns under 880 px). Sliders show their label with the value on the right in muted text; accent-color is the shared accent.
- Convergence is a plain surface card. The verdict is a compact badge (Check on success, AlertTriangle on warning) with the same text and data-testid. Fingerprints are monospace; Shape counts are right-aligned and muted.
- Participant cards: status is a dot plus label (success when online, muted when offline); the Disconnect/Reconnect control is a small bordered ghost button, not a switch, as the lead asked. The focused card has a 2px accent outline.
- In flight: monospace 28 px rows, count pill beside the heading, "Nothing in flight" empty state. On phones each row wraps to two lines.
- Measured canvas top at 1280x720 is 473 px (was 545 px; limit 590). No horizontal scroll at 1440 or 1280 with 2 or 5 Participants; the phone overflow (410 px for 390 px) is gone.
- The "online toggle styled as a switch" line of the description is not implemented; the button is used instead (see above).

