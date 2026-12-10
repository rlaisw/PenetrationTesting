# Bug Fix: USER_CONTROL deferral no longer masked as "host transport failed"

- **Slug**: a301-11120-mcp-connection-fail
- **Fixed**: 2026-12-08
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The `windows_default_printer` MCP-action's `_invoke` classification now recognizes the USER_CONTROL consent-wait exhaustion (the honest `_DEFERRAL` envelope: the target desktop user stayed active / the approval prompt went unanswered — nothing ran) and surfaces a `windows-mcp-deferred-user-active` remedy instead of the generic "host transport failed" that reads as a broken connection. This completes the classification family: lane outage → service down; CONTROL_UNAVAILABLE → desktop locked; USER_CONTROL → prompt/retry.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `src/agentic_rag_mcp/mcp_action/actions.py` | modified | third classification branch in `_invoke`: reason containing `USER_CONTROL` raises an actionable `_ActionError` with the `windows-mcp-deferred-user-active` remedy ("answer the prompt on the machine or ask again in a few seconds — the connection is fine") |
| `tests/unit/test_mcp_action_actions.py` | added test + import | `test_validation_error_distinguishes_user_control_deferral_from_transport` pins the new remedy using the real `_DEFERRAL` constant imported from `windows_mcp.client` (kept in sync, per the assessment's brittleness risk); import order fixed for ruff I001 |

## Diff Highlights

```python
# actions.py _invoke — the consent-wait exhaustion is a deferral, not an outage
if lane_reason and "USER_CONTROL" in lane_reason:
    raise _ActionError(
        "host deferred the call",
        reason=(
            "error:windows-mcp-deferred-user-active — the target "
            "desktop deferred the request while its user is active "
            "(an approval prompt may be waiting there); nothing ran; "
            "answer the prompt on the machine or ask again in a few "
            "seconds. The connection is fine."
        ),
    )
raise _ActionError("host transport failed")
```

## Tests Added or Updated

- `tests/unit/test_mcp_action_actions.py::test_validation_error_distinguishes_user_control_deferral_from_transport` — a mocked `call_tool` returning the real `_DEFERRAL` blocked envelope yields the deferral remedy; asserts "approval prompt", "ask again in a few seconds", "The connection is fine", and that "host transport failed" is absent. Regression coverage for the lane-unavailable and CONTROL_UNAVAILABLE branches remains in their existing tests.

## Local Verification

- `.venv/bin/python -m pytest tests/unit/test_mcp_action_actions.py -q` → **136 passed** (incl. the new test)
- `.venv/bin/python -m pytest tests/unit/test_mcp_action_*.py -q` → **613 passed**
- `.venv/bin/python -m ruff check` on both changed files → **All checks passed** (the I001 introduced by the new import was fixed by ordering the block)
- Live counter-check (assessment): a direct PowerShell tool call against a301-11120 succeeds (`Response: ok`) — the connection is fine; the 08:48:25 failure (73.5 s) was the deferral path this fix now names honestly.

## Deviations from Assessment

None — the applied change is the assessment's preferred remediation (third classification branch in `_invoke`, `_DEFERRAL` marker kept in sync via the imported constant).

## Follow-ups

- **Ship it**: hot-patched into the running sidecar (same pattern as the two previous fixes); a later `deploy redeploy` bakes it into the image from source.
- The deferral is honest behavior — the action still cannot run while the desktop approval prompt is unanswered; the fix names the real remedy.
- Future hardening (noted in the assessment): have `call_tool` return a structured failure `kind` instead of reason-string matching, so the three classifications (and any future ones) don't rely on substring markers.
- Consider recording the failure kind (transport / control-unavailable / deferral) as a structured audit field so recurring-failure analysis doesn't parse reason strings.
