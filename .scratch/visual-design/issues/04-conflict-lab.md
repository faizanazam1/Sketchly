# 04: Conflict lab

**What to build:** Style the /lab page with the shared look. A page header with the title, a one-line explanation, the Participant count, and the "Random edits" and "Settle" buttons (Settle primary). The network controls (delay, drop rate, reordering) as a compact labelled group. Each simulated Participant as a card: its name, an online toggle styled as a switch, its Shape count and fingerprint in `--font-mono`, and its board with the shared tool bar. The convergence verdict as a badge (success when converged, warning otherwise). The queued messages as a tidy monospace list with a count. Cards sit in a responsive grid that shows two to five Participants without horizontal page scrolling at 1440 px.

**Blocked by:** 02 (Board header and tool bar)

**Status:** ready-for-agent

- [ ] The lab matches the description at 1440×900 with 2 and 5 Participants, checked in screenshots
- [ ] Every lab `data-testid` and accessible name is kept; the lab still makes no network requests
- [ ] All tests pass; existing assertions unchanged
