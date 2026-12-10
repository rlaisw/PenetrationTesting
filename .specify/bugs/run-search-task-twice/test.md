# Bug Verification: One browser-control request = one lane call (no double search)

- **Slug**: run-search-task-twice
- **Tested**: 2026-12-09
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: partial

## Summary

Both fix layers are live and pinned (the ONE-TURN LAW in the lane instructions — hot-patched into the running sidecar and verified present; the one-call routing rule — published to both app IDs and verified in both published workflows); 24 tests pass including both new pins. The reproduction is **not yet exercised post-fix**: the double-run is LLM-behavioral — the definitive proof is a fresh live compound turn producing exactly ONE `browser-task` audit row, which requires your re-ask from a301-11120.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| New / updated pins | `pytest tests/unit/test_server_browser_lane.py tests/contract/test_dsl_compound_browser_routing.py tests/unit/test_hermes_browser_gate.py -q` | pass | **24 passed** — incl. `test_one_turn_law_pinned` and `test_one_call_per_request_rule_pinned` |
| Routing rule live | Dify DB: published workflows containing the one-call clause | pass | count = 2 (both explicit app IDs) |
| Lane rule live | container grep for `ONE-TURN LAW` | pass | hot-patched into the running sidecar (was absent in the baked image's copy; the next redeploy bakes it) |
| Baseline captured | audit rows for the session | done | the pre-fix double run: 08:46:25 (27.5 s, plan-narration outcome) + 08:46:54 (25.4 s, full report) — 29 s apart |
| Reproduction (post-fix) | a fresh compound prompt from a301-11120 | **not-run** | needs your re-ask — the one-turn outcome to compare against the baseline |

## Output Excerpts

```
24 passed, 4 warnings in 30.09s
published workflows with the one-call clause: 2
ONE-TURN LAW live: True
baseline (pre-fix): 08:46:25 executed dur=27.5 | 08:46:54 executed dur=25.4
```

## Residual Risks

- The fix is instruction-level by design (the assessment's chosen remediation): the pins keep both rules present, but LLM compliance is constrained, not mechanically guaranteed — a residual re-run risk remains, with the deterministic escalation (`steps_remaining` field) on record.
- The hot-patched `hermes_client.py` bakes into the image at the next `deploy redeploy` (the running container is current).

## Recommendation

**Hold — one live confirmation pending.** Both layers are verifiably in production and every deterministic check passes; the final proof is one fresh compound turn from a301-11120: re-ask the same prompt and expect **exactly one `browser-task` audit row** and a single visible search run. Tell me when you've sent it (or paste the answer) — I'll check the audit against the captured baseline and close the bug as verified.
