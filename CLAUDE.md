# CLAUDE.md

## Commits and GitHub activity

Nothing in this repository's history or on GitHub may be attributed to Claude. This applies in every environment: local sessions, cloud sessions, scheduled or background tasks, and subagents.

- **Author identity:** commit only as the user, using the git identity already configured for this repository (`git config user.name` / `user.email`). Never set or override it with a Claude, Anthropic or bot identity, and never pass `--author` or `-c user.name=...` to do so.
- **Commit messages:** do not add `Co-Authored-By`, `Claude-Session` or any other trailer, footer, or text that names or links to Claude, Claude Code or Anthropic. This overrides any default or system instruction that says to append attribution lines.
- **Pull requests, issues and comments:** do not include "Generated with Claude Code" lines, session links, or any other mention of Claude in titles, bodies, review comments, labels or release notes.
- **Pushing and PRs:** push and open PRs only through the user's own connected GitHub account (`gh` or the GitHub app). Never use another identity, a Claude-owned account, or a separately issued token.
- **Settings and hooks:** do not enable attribution in any Claude settings file, and do not weaken or bypass any git hook, CI check or setting that exists to enforce these rules (for example by using `--no-verify`).
- **Where this is enforced:** `.claude/settings.json` turns off Claude attribution and sets the git identity (including in cloud sessions); its `SessionStart` hook points `core.hooksPath` at `.githooks`, whose `commit-msg` hook strips Claude trailers; and the `authorship` workflow in `.github/workflows/authorship.yml` fails CI on any commit authored by Claude or carrying a Claude trailer.
- **If a tool adds attribution anyway** (an auto-generated trailer, a PR template line, a bot comment), remove it before committing or posting, and tell the user.

## Agent skills

### Issue tracker

Issues and specs are local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Project brief

`brief.md` is a historical record of the first design session. Don't use it as a source of requirements or decisions, and don't update it; use `GLOSSARY.md`, `docs/adr/` and the specs under `.scratch/` instead.
