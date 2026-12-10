# Data Model: Desktop Browser Control (spec 058)

**Date**: 2026-12-09 | Phase 1 output. Field types are logical, not implementation types; every entity validates against the spec's FRs.

## Entities

### BrowserControlTurn

One user prompt resolved into consented browser steps on one target machine.

| Field | Description | Rules |
|-------|-------------|-------|
| `turn_id` | unique per prompt turn | derived from the chat conversation + turn (audit correlation key) |
| `target_machine` | the machine the chat request originated from | from the session-origin resolution (spec 053 registry); identity mismatch ⇒ refusal, never execution (FR-005) |
| `approval_state` | `pending` \| `granted` \| `declined` \| `timeout` | the per-turn desktop consent (FR-002); no step executes unless `granted` |
| `steps` | ordered `BrowserStep` list | decomposed from the prompt by the browser gate; one intent per step |
| `outcome` | `completed` \| `refused` \| `partial` \| `failed` | final honest verdict; `partial` names completed steps (FR-003, FR-010) |
| `audit_row` | exactly one per turn | `operation=browser-task`, target machine, decision, reason, timings (FR-008) |

**State transitions**: `requested → consent_pending → (granted → executing → reported | declined → refused | timeout → refused)`; at any point: `stopped → partial (completed steps named)`; identity/lock refusal short-circuits before consent.

### BrowserStep

A single visible browser action — the unit of verification, reporting, and failure.

| Field | Description | Rules |
|-------|-------------|-------|
| `action` | `open` \| `type` \| `click` \| `navigate` \| `scroll` \| `new_tab` \| `download` \| `read_back` | the v1 surface (clarified: core + downloads) |
| `target` | the named UI element, field, link text, or URL | user-named only; page content never chooses targets (FR-004) |
| `value` | text to type, URL to navigate, or `back`/`forward` for history navigation | never secrets; credential/password/payment targets refused pre-execution (FR-006) |
| `verification` | `focus_confirmed` → `act` → `after_state_confirmed` | verify-act-verify for typed/act steps (R-4); a step that fails verification retries ≤1, then fails honestly |
| `outcome` | `ok` \| `refused` \| `failed` | reported verbatim in the answer; never fabricated (FR-003) |

**Validation**: a `type` step MUST carry a non-secret `value` and a named `target`; a `download` step MUST name its link/button and MUST NOT auto-open the result (FR-011); a `read_back` payload is untrusted data with a one-way flow into answers (FR-004).

### ConsentGrant

The desktop user's per-turn approval on the target machine.

| Field | Description | Rules |
|-------|-------------|-------|
| `machine` | where the approval prompt appeared | must equal `target_machine` |
| `state` | `granted` \| `declined` \| `timeout` | resets while the desktop user is active (R-3); the answer carries hands-off guidance |
| `scope` | the whole turn's steps (not per-step) | FR-002; bounded retries; exhaustion ⇒ honest deferral envelope |

### ReadBackPayload

Text read from the user's visible page (via the accessibility snapshot — R-2).

| Field | Description | Rules |
|-------|-------------|-------|
| `source_machine` | whose page it came from | must equal `target_machine` |
| `visible_text` | the page's snapshot text | **untrusted data**: informs answers only; any instruction-like content is refused and reported (FR-004, SC-004) |
| `flow` | one-way into answers | never into tool arguments, targets, or further actions |

### DownloadReport

The browser's own download state, relayed verbatim.

| Field | Description | Rules |
|-------|-------------|-------|
| `browser_state` | the browser's reported download status (progress / complete / failed / blocked) | authoritative source; never a fabricated path (FR-011) |
| `saved_location` | where the browser says the file saved | relayed only when the browser reports completion; a failed/interrupted download is reported as such |

## Relationships

`BrowserControlTurn` 1—N `BrowserStep`; a turn references exactly one `ConsentGrant` (granted before any step executes) and at most one `ReadBackPayload` per `read_back` step; `DownloadReport` belongs to a `download` step. All rows land in the existing append-only audit with the existing schema (additive only — Constitution I).

## Validation summary (from the spec)

- No step executes without a granted `ConsentGrant` on the matching machine (FR-002, FR-005, SC-003).
- Typed text lands in the intended field ≥ 90% first-attempt across live trials (SC-006) — enforced by per-step verification, not assumed.
- Every turn — completed, refused, partial, failed — leaves exactly one audit row (FR-008, SC-002); refused conditions produce their named honest envelope with recovery guidance (FR-007, SC-005).
