# AGENTS.md

Repository: PenetrationTesting (AI-driven pentest control plane, pilot).

## Ground rules

- Define scope in `specs/<NNN>-<name>/spec.md` before code; use `.kilo/commands/` speckit commands.
- Never commit secrets, credentials, client data, or capture artifacts. `config/.env` stays local.
- Every route imports the deterministic guardrails; no route may bypass them.
- Every allow/deny writes the audit entry before the action; audit failure means no run.
- Denials are audited with a stable reason; never leak paths or secrets in responses.

## Validation commands

```bash
npm run lint
npm run typecheck
npm run test          # unit + contract + integration + perf
npm run test:e2e      # Playwright (apps must be running)
npm run verify:audit -- <audit.jsonl>
npm run install:readiness # live packages (feature 002)
```

## Layout

- `apps/{browser,gateway,orchestrator}`
- `packages/{contracts,store,guardrails,services,egress}`
- `tests/{unit,contract,integration,e2e,perf,fixtures}`
- `specs/` — feature specs; `docs/` — runbook and wiring; `BUILD.md`
