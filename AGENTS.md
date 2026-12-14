# AGENTS.md

Repository: PenetrationTesting (penetration-testing project).

## Ground rules

- Define scope in `specs/<NNN>-<name>/spec.md` before writing code; use the
  speckit commands in `.kilo/commands/`.
- Never commit secrets, credentials, client data, or capture artifacts.
- Add the stack's validation commands (lint/test) here when the first code lands.

## Layout

- `specs/` — feature specs
- `.specify/` — spec-kit tooling
- `tests/` — automated checks
