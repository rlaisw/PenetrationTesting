# Contract — Role enablement and verification

All calls carry the gateway-signed context (`req.slug`, `actor`, `correlationId`);
the client never supplies a slug. Every route is guarded by scope hash, approval,
rate limit, one-run-per-slug, and audit-before-action.

## 1. Readiness (startup gate)

`install/readiness.json` must have `verdict: "ready"` and no `fail` check on a
mandatory role before live mode starts.

| Component | Minimum checks | Mandatory |
|---|---|---|
| `cybermes` | `transport`, `reachability`, `tool-allowlist` | no |
| `artex` | `reachability`, `loopback`, `token`, `transport` | yes |
| `strix` | `version` | yes for recon/scan phases |

## 2. Cybermes — knowledge/SOP

`POST /sop` (orchestrator, internal assertion required)

```json
{ "scope_hash": "<sha256>" }
```

- `202 { "hints": <count> }` — at most the allowlisted knowledge tools were used;
  hints written to `hints/sop/` for in-scope targets only.
- If Cybermes is not configured: `502 assessment_failed`. If the run does not
  require guidance, the caller may continue with scan (guidance is advisory).
- Non-allowlisted tool requested by the adapter is refused locally; the response
  is still successful with fewer hints and an audit entry `tool_not_allowed`.

## 3. ARTEX — verification (only writer to `verified/`)

`POST /artex/verify`

```json
{ "scope_hash": "<sha256>" }
```

Responses:
- `202 { "phase_run_id": "<uuid>", "status": "completed" }`
- `502 assessment_failed` — adapter error, malformed response, out-of-scope finding,
  or verification could not run. No `verified/` write, no report.
- `504 assessment_timeout` — verification exceeded `RUN_TIMEOUT_MS`. Same
  no-write guarantee.
- `409 phase_order` / `403 scope_mismatch` / `428 approval_required` /
  `429 rate_limited` — rejected before the adapter is called.

Result semantics (inside the adapter, persisted per finding):

| ARTEX outcome | Persisted status | In report |
|---|---|---|
| reproduced with evidence | `verified` | yes |
| not reproducible / inconclusive | `cannot_confirm` | no (excluded count only) |

## 4. Report

Report build (gateway) produces an immutable folder `reports/<report_id>/`:

```json
{
  "report_id": "<uuid>",
  "kind": "initial",
  "scope_hash": "<sha256>",
  "findings": [ { "finding_id": "...", "status": "verified", "severity": "high" } ],
  "excluded_unverified": 3,
  "guidance": { "available": false },
  "built_at": "2026-12-16T08:00:00Z"
}
```

Rules: `findings[].status` is always `verified`; `excluded_unverified` is a count
only (no titles, endpoints, or evidence); `guidance.available` records Cybermes
absence.

## 5. Error taxonomy

Adapter codes are recorded as the audit reason and phase-run error code; the HTTP
problem code is always from the frozen problem schema (`assessment_failed`,
`assessment_timeout`, `audit_unavailable`, …).

| Audit/code | HTTP | Meaning | Writes? |
|---|---|---|---|
| `not_ready` | 503 `assessment_failed` | readiness missing or a mandatory role failed | no |
| `upstream_failed` | 502 `assessment_failed` | adapter error, malformed response, out-of-scope result | no |
| `assessment_timeout` | 504 | package exceeded run timeout | no |
| `auth_failed` | 502 `assessment_failed` | ARTEX/Cybermes credential rejected | no |
| `transport_error` | 502 `assessment_failed` | package unreachable | no |
| `bad_response` | 502 `assessment_failed` | package payload failed validation | no |
| `tool_not_allowed` | 200 (degraded) | Cybermes tool outside allowlist; skipped | SOP hints only |
| `guidance_unavailable` | 200 (degraded) | Cybermes unavailable mid-run | run continues |
| `phase_order` | 409 | verify without completed scan or wrong order | no |
| `scope_mismatch` | 403 | scope hash differs from approval | no |
| `approval_required` | 428 | missing/expired approval | no |
| `rate_limited` | 429 | per-slug rate exceeded | no |
| `phase_conflict` | 409 | another run active for the slug | no |
| `audit_unavailable` | 503 | audit write failed | no (fail closed) |

All denials are audited with the code as the stable reason; responses never echo
paths, tokens, or upstream payloads.

## 6. Non-goals

No change to the Dify app, gateway auth, scope schema, approval format, or the
Strix CLI invocation. `artex/verify` remains the only caller of the verify adapter.
