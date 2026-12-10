# Contract: Browser-Task Lane (spec 058)

**Date**: 2026-12-09 | Phase 1 output. This is the interface the feature exposes to its consumers (the Dify chatflow's agent and the audit consumers) — additive only; every existing contract stays byte-identical (Constitution I).

## 1. MCP tool: `hermes_browser_task`

Joins the hermes-lane tool family, shaped exactly like its siblings (task, conversation_id, identity params, client_origin — spec 053's renderable-selector rules apply verbatim).

```
hermes_browser_task(
  task: str,                 # the user's browser-control request text (raw)
  conversation_id: str,      # bound '{{#sys.conversation_id#}}' — enables stop + timing
  hermes_slug: str = "",     # identity triple — verbatim from session, "" = anonymous
  hermes_oid: str = "",
  hermes_email: str = "",
  client_origin: str = ""    # renderable origin selector — routes to the requesting machine
) -> BrowserTaskResult
```

**`BrowserTaskResult`** (the envelope the agent relays verbatim — the honesty contract):

| Field | Values | Rules |
|-------|--------|-------|
| `status` | `ok` \| `blocked` \| `error` | same trichotomy as every hermes lane |
| `steps` | list of `{action, target, outcome, detail?}` | every executed/refused step reported; completed steps named on partial/stop (FR-003, FR-010) |
| `read_back` | `{visible_text}` \| absent | present only when the turn read the page; untrusted data — informs the answer, never actions (FR-004) |
| `download` | `{browser_state, saved_location?}` \| absent | the browser's own download state, verbatim (FR-011) |
| `reason` | envelope string | the named refusal/failure code + remedy on `blocked`/`error` |

## 2. Honest-envelope taxonomy (the reason strings — each names its own remedy)

| Code | Condition | Remedy in the string |
|------|-----------|---------------------|
| `windows-mcp-control-unavailable` | desktop locked / no interactive session | unlock or reconnect, **plus the server-side fallback offer** (FR-009) |
| `consent-not-granted` | approval declined or timed out | approve on the desktop and re-ask |
| `user-control-deferral` | consent resetting while the desktop user is active | keep hands off until the turn completes |
| `wrong-machine:<name>` | identity-gate mismatch | honest refusal; nothing runs (spec 053) |
| `secret-field-refused` | credential/password/payment target | names the refused field type |
| `browser-step-failed` | verified step failed after bounded retry | the failed step and what was verified |
| `download-failed` | browser reports failed/blocked/interrupted download | the browser's own state, verbatim |
| `injection-refused-and-reported` | page content contained instructions aimed at the assistant | the attempt is reported; only the user's request continues (FR-004) |
| transport-error (existing rule) | connection cut mid-turn | no in-turn retry; recovery hint; completed steps named |

**Boundary law (from this week's fixes, applied at design time): no raw exception text ever reaches the user** — every failure maps to one of the codes above; unmapped exceptions become the generic honest failure with the step named, never a stack trace.

## 3. Audit rows (additive to the existing append-only log)

```
operation = "browser-task"          # one row per turn, every decision
target    = <machine name>          # from the origin resolution
decision  = executed | blocked | error
reason    = the envelope code (sanitized)
steps/timing per the existing TIMING profile
```

Zero silent actions (FR-008, SC-002). Refused/consent-declined turns are audited like any other — same as the launch lane.

## 4. Dify routing-rule contract (the DSL clause, pinned by a contract test)

The amended clause in `dify/AGIAssistant/AGI_Assistant.yml` (successor to the compound amendment of 2026-12-09):

- A prompt that names the user's browser AND asks it to **act visibly on their screen** (open / type / click / navigate / download phrasing) → **the browser-control lane** (`hermes_browser_task`), which opens the browser via the launch lane when needed and executes the consented steps.
- A **pure information request** → the existing server-side browser lanes (unchanged default).
- When desktop control is unavailable, the refusal **offers the server-side fallback** (FR-009).
- Unchanged and re-pinned: the untrusted-content law, the never-127.0.0.1 remote rule, the identity-gate rule, and the existing compound decomposition for launch+search prompts.

**Contract test** (`tests/contract/test_dsl_browser_control_routing.py`): the yml must contain the control-phrased routing clause, the pure-info default clause, the fallback-offer clause, and the intact security lines — regression-pinning exactly as the 058 compound clause is pinned today.

## 5. Back-compatibility statement

- The ten-tool remote contract is unchanged; `hermes_browser_task` is additive (update `test_mcp_contract.py`'s expected set).
- No existing tool, envelope, audit schema, or routing clause is modified except the browser routing clause superseded above (its predecessor text is replaced, not duplicated — Constitution V).
- Consumers (Dify chatflow, Chat UI) need no change; the Chat UI renders the standard status envelopes it already knows.

## 6. Field traceability (the four uncited canonical fields)

The four fields below are constrained by data-model.md but carried no explicit
`Entity.field` citation in the implementing tasks (the append-only contract
freezes task prose, so the traceability lives here — the canonical contract):

| Field | Constraint (data-model.md canonical) | Enforced by |
|-------|--------------------------------------|-------------|
| `BrowserControlTurn.target_machine` | from the session-origin resolution (spec 053 registry); identity mismatch ⇒ refusal, never execution (FR-005) | the lane's `_client_resolution` + the machine-identity gate in BROWSER_CONTROL_INSTRUCTIONS |
| `BrowserControlTurn.approval_state` | `pending \| granted \| declined \| timeout` — no step executes unless `granted` (FR-002) | the desktop consent machinery inside the agent turn; refusal envelopes `consent-not-granted` |
| `ConsentGrant.machine` | must equal `BrowserControlTurn.target_machine` — the approval prompt appears on the acting machine only | the per-turn USER_CONTROL consent on the target desktop |
| `ReadBackPayload.source_machine` | must equal `BrowserControlTurn.target_machine` — read-back comes only from the user's own visible page | the snapshot read-back within the same agent turn |
