# Data Model — Enable Cybermes and ARTEX Roles

No new schemas are introduced. This model documents the existing entities the
feature activates and the fields the new rules depend on.

## PackageRole (configuration)

| Field | Type | Rules |
|---|---|---|
| `name` | `cybermes \| strix \| artex` | one row per packaged role |
| `enabled` | boolean | from env presence (`CYBERMES_MCP_COMMAND`, `STRIX_COMMAND`, `ARTEX_URL`+`ARTEX_TOKEN`) |
| `mandatory` | boolean | `true` for ARTEX, `false` for Cybermes/Strix |
| `write_lane` | string | `hints/sop/` (Cybermes), `hints/recon/` + `hints/scan/` (Strix), `verified/` (ARTEX) |

## ReadinessReport (`install/readiness.json`)

| Field | Type | Rules |
|---|---|---|
| `report_id` | uuid | stable per run |
| `generated_at` | ISO-8601 | freshness checked at startup |
| `verdict` | `ready \| blocked` | live mode requires `ready` |
| `checks[]` | ReadinessCheck | at least one check per enabled role |
| `checks[].component` | enum | `cybermes \| strix \| artex \| egress` |
| `checks[].check` | enum | includes `tool-allowlist`, `reachability`, `token`, `transport`, `version` |
| `checks[].status` | `pass \| fail \| skip` | any `fail` on a mandatory role ⇒ not ready |

## PhaseRun (per slug, `data/<slug>/runs/`)

| Field | Type | Rules |
|---|---|---|
| `run_id` | uuid | unique |
| `slug` | string | derived from session; never client-supplied |
| `scope_hash` | sha256 | identical across recon → scan → verify |
| `phase` | `recon \| scan \| verify` | strict order |
| `status` | `running \| completed \| failed` | `failed` blocks report |
| `error_code` | string? | set on failure from the taxonomy |

Transitions: `recon.completed` → `scan.running` → `scan.completed` →
`verify.running` → `verify.completed` → report build. Any `failed` is terminal for
that run; retest starts a new run.

## Hint (`data/<slug>/hints/{sop,recon,scan}/`)

| Field | Type | Rules |
|---|---|---|
| `hint_id` | uuid | unique |
| `phase` | `recon \| scan` | SOP hints are guidance, not findings |
| `target` | string | must be inside approved scope |
| `title`, `detail` | string | size-limited; no secrets |
| `source_package` | string | `cybermes-sop \| strix-recon \| strix-scan` |

## VerifiedFinding (`data/<slug>/verified/`)

| Field | Type | Rules |
|---|---|---|
| `finding_id` | uuid | unique |
| `origin_hint_id` | uuid | must reference an existing scan hint |
| `status` | `verified \| cannot_confirm` | only `verified` enters the report |
| `reproduction` | object | evidence reference from the re-execution |
| `severity`, `cvss`, `cwe` | scalar | carried from the hint, not invented |
| `verified_at` | ISO-8601 | set by ARTEX adapter |

Uniqueness: one verified/cannot_confirm record per `origin_hint_id` per run;
duplicate hints keep the latest verified result.

## Report (`data/<slug>/reports/`)

| Field | Type | Rules |
|---|---|---|
| `report_id` | uuid | immutable folder name |
| `kind` | `initial \| retest` | retest is a new folder |
| `findings[]` | VerifiedFinding | `status = verified` only |
| `excluded_unverified` | integer | count of `cannot_confirm` + unreproduced hints |
| `guidance` | `{ available: boolean }` | false when Cybermes was unavailable |
| `scope_hash` | sha256 | must match the run |
| `built_at` | ISO-8601 | immutable afterwards |

Validation rules from requirements: FR-005 (verified-only), FR-009 (per-slug
isolation), FR-010 (no secrets), FR-012 (failed verification ⇒ no report).
