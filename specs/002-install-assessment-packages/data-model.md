# Phase 1 Data Model: Install Assessment Packages

**Feature**: `specs/002-install-assessment-packages`
**Date**: 2026-12-15

## Entities

### Installation manifest

| Field | Type | Rules |
|---|---|---|
| `manifest_id` | uuid | one per host installation |
| `created_at` | ISO-8601 | |
| `operator` | string | who approved the pins |
| `components` | ComponentPin[] | exactly one entry per `cybermes`, `strix`, `artex` |

State: `draft → approved → installed → verified`; any pin edit returns to `draft`.

### ComponentPin

| Field | Type | Rules |
|---|---|---|
| `name` | enum | `cybermes`, `strix`, `artex` |
| `source` | URI | pinned repository or OCI reference |
| `revision` | string | git commit SHA or OCI digest; never a floating tag |
| `version` | string | Cybermes v3.5.1, Strix 1.8.1, ARTEX 0.7.1 by default |
| `checksum` | string or null | artifact checksum when a tarball/binary is used |
| `image_digest` | string or null | required for ARTEX OCI images |
| `license` | string | recorded for compliance (Apache-2.0 / AGPL-3.0) |
| `transports` | enum[] | `mcp-stdio`, `cli`, `rest` |
| `ports` | string[] | e.g. `127.0.0.1:8787`, `127.0.0.1:8788`; internal ports excluded |
| `lanes` | string[] | write lanes the package is allowed to fill |
| `secret_refs` | string[] | names only, never values (`STRIX_LLM`, `LLM_API_KEY`, `ARTEX_TOKEN`) |

### Readiness report

| Field | Type | Rules |
|---|---|---|
| `report_id` | uuid | |
| `generated_at` | ISO-8601 | |
| `verdict` | enum | `ready`, `blocked` |
| `checks` | ReadinessCheck[] | at least one per component + egress + identity |
| `blocking_reasons` | string[] | required when `blocked` |

### ReadinessCheck

| Field | Type | Rules |
|---|---|---|
| `component` | enum | `cybermes`, `strix`, `artex`, `egress`, `identity`, `storage` |
| `check` | enum | `version`, `reachability`, `transport`, `tool-allowlist`, `lane`, `token`, `llm-key`, `loopback`, `ruleset` |
| `status` | enum | `pass`, `fail`, `skip` |
| `detail` | string | stable code + short text, no secrets |

### Adapter run

| Field | Type | Rules |
|---|---|---|
| `run_id` | uuid | |
| `slug` | string | owning workspace |
| `phase` | enum | `recon`, `scan`, `sop`, `verify` |
| `package` | enum | `cybermes`, `strix`, `artex` |
| `transport` | enum | `mcp-stdio`, `cli`, `rest` |
| `status` | enum | `running`, `completed`, `failed` |
| `started_at`, `finished_at` | ISO-8601 | finished null while running |
| `output_hash` | string or null | hash of the mapped lane output |
| `error` | object or null | `{code, message}` with taxonomy code only |

State: `running → completed | failed`; retry creates a new `run_id`.

### Package task

| Field | Type | Rules |
|---|---|---|
| `task_id` | string | ARTEX task id |
| `slug` | string | maps to exactly one ARTEX company |
| `company` | string | derived from slug, one per slug |
| `state` | enum | `created`, `running`, `succeeded`, `failed`, `cancelled` |
| `turbo` | boolean | MUST be `false` |
| `findings_exported` | integer | count written to `verified/` |
| `started_at`, `finished_at` | ISO-8601 | |

### Hint mapping

| Field | Type | Rules |
|---|---|---|
| `package` | enum | `cybermes`, `strix` |
| `source_ref` | string | run directory or MCP result reference |
| `parser` | string | pinned parser/version identifier |
| `lane` | enum | `hints/sop`, `hints/recon`, `hints/scan` |
| `hint_count` | integer | 0 or more |
| `output_hash` | string | hash of the mapped hint set |

A mapping is rejected if the package writes outside its declared lane or the parser
cannot read the pinned output schema.

### Egress plan

| Field | Type | Rules |
|---|---|---|
| `bridge` | string | dedicated assessment bridge, default `pt-assess` |
| `allowed_targets` | string[] | resolved scope IPs/CIDRs only; wildcards forbidden |
| `llm_host` | string | configured Strix/ARTEX LLM endpoint host |
| `applied_at` | ISO-8601 | |
| `cleanup` | enum | `pending`, `done`, `failed` |

### Acceptance run

| Field | Type | Rules |
|---|---|---|
| `slug` | string | pilot workspace |
| `target` | string | local lab target, inside approved scope |
| `phases` | enum[] | recon, scan, verify |
| `report_id` | uuid | published report |
| `verified_count` | integer | ≥1 for acceptance |
| `audit_verdict` | enum | `ok`, `broken` |
| `isolation_checks` | object | loopback, cybermes-offline, cross-slug results |

### Rollback record

| Field | Type | Rules |
|---|---|---|
| `stopped` | string[] | containers/services stopped |
| `volumes_preserved` | string[] | default behavior |
| `purge_requested` | boolean | false unless explicitly requested |
| `ports_closed` | string[] | verified closed after rollback |
| `artifacts_kept` | string[] | audit/report locations |

## Relationships

- Installation manifest 1—3 ComponentPins.
- Readiness report 1—N checks; each check traces to a ComponentPin.
- Adapter run references the workspace, phase, and package pin.
- ARTEX task 1—N exported verified findings; one company per slug.
- Acceptance run references one report, its audit view, and isolation checks.
- Egress plan is applied per adapter run and cleaned after.

## Derived invariants

1. No adapter run exists without a `ready` readiness report for its component.
2. No ARTEX task is created with `turbo: true` or a company not derived from the slug.
3. No hint is written outside its package's declared lane.
4. No verified finding is exported from ARTEX unless the task succeeded.
5. No rollback removes volumes unless `purge_requested` is true.
6. Loopback ports for ARTEX never appear as non-loopback listeners.
