# Bug Fix: One browser-control request = one lane call = all steps in that turn

- **Slug**: run-search-task-twice
- **Fixed**: 2026-12-09
- **Assessment**: ./assessment.md
- **Status**: applied (live)

## Summary

Both instruction layers now pin the single-execution discipline: the lane's internal agent must execute every numbered step in its one turn (never end on a planning narration), and the Dify agent must never call `hermes_browser_task` a second time in a turn — a partial or plan-like result is relayed verbatim to the user, mirroring the proven transport no-retry rule.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `src/agentic_rag_mcp/hermes_client.py` | modified | `BROWSER_CONTROL_INSTRUCTIONS` gains the ONE-TURN LAW: every step in the single turn; a turn that cannot complete ends with `BROWSER: PARTIAL` naming completed + remaining steps, never a plan |
| `dify/AGIAssistant/AGI_Assistant.yml` | modified | the spec-058 routing clause gains the one-call rule: ONE call per request; never a second call in the same turn; partial/plan-like results are relayed verbatim (the transport no-retry pattern applied to this class) |
| `tests/unit/test_server_browser_lane.py` | added pin | `test_one_turn_law_pinned` — the internal-agent mandate |
| `tests/contract/test_dsl_compound_browser_routing.py` | added pin | `test_one_call_per_request_rule_pinned` — the routing-clause rule |

## Diff Highlights

```text
ONE-TURN LAW (bug run-search-task-twice): execute EVERY numbered step in
this ONE turn — NEVER end the turn on a planning narration or after only
the first step; a turn that cannot complete all steps ends with BROWSER:
PARTIAL naming the completed and remaining steps, never a plan.

ONE call per browser-control request: never call the tool a second time
in the same turn; if its result is partial or plan-like, relay that
result verbatim to the user and let them re-ask.
```

## Tests Added or Updated

- `test_server_browser_lane.py::test_one_turn_law_pinned` — the internal agent's mandate
- `test_dsl_compound_browser_routing.py::test_one_call_per_request_rule_pinned` — the Dify agent's rule

## Local Verification

- pytest lane + routing suites → **13 passed** (both new pins included)
- `yaml.safe_load` on the amended yml → parses clean
- **Live**: both explicit app IDs published; the one-call clause verified in both published workflows (DB count = 2)

## Deviations from Assessment

None — both one-liners applied as proposed; the two assessment open questions (the user-named engine vs Bing-first; the residual instruction-level LLM risk) remain open by design — they are recorded in the assessment and are not part of this fix.

## Follow-ups

- Retest the same compound prompt from a301-11120 — expect ONE `browser-task` audit row and one visible search run.
- If the double-run recurs despite the pins, the escalation is the deterministic option from the assessment (a machine-checkable `steps_remaining` field asserted by the honesty check).
- The user-named-engine question (google.com honored vs Bing-first) is a separate small report if you want that behavior change.
