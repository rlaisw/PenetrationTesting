# Bug Fix: Set-default-printer failure now surfaces the real desktop-control remedy

- **Slug**: set-default-printer-office-mcp-fail-come-back-again
- **Fixed**: 2026-12-08
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The `windows_default_printer` MCP-action no longer masks a `CONTROL_UNAVAILABLE` service-state error as generic "host transport failed". `_invoke` now classifies the target desktop-control-unavailable case and surfaces an honest, actionable remedy (`windows-mcp-control-unavailable` — unlock/reconnect the desktop) while keeping the transport-outage branch and the generic fallback unchanged.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `src/agentic_rag_mcp/mcp_action/actions.py` | modified | `_invoke` now raises an actionable `_ActionError` when the `windows-mcp-tool-error` reason contains `CONTROL_UNAVAILABLE` — sanitized remedy naming the desktop-control case (locked/no interactive session), never "host transport failed" |
| `tests/unit/test_mcp_action_actions.py` | added test | `test_validation_error_distinguishes_control_unavailable_from_transport` pins the new remedy and asserts "host transport failed" is absent |

## Diff Highlights

```python
# actions.py _invoke — classify the desktop-control state, not a transport outage
if lane_reason and "CONTROL_UNAVAILABLE" in lane_reason:
    raise _ActionError(
        "host control unavailable",
        reason=(
            "error:windows-mcp-control-unavailable — the target "
            "desktop control is unavailable (machine locked or no "
            "interactive session); unlock or reconnect it (console/"
            "RDP), then retry. The lane and bridge are up — this is "
            "not a transport failure."
        ),
    )
raise _ActionError("host transport failed")
```

## Tests Added or Updated

- `tests/unit/test_mcp_action_actions.py::test_validation_error_distinguishes_control_unavailable_from_transport` — a mocked `call_tool` returning the real `CONTROL_UNAVAILABLE` payload yields the `windows-mcp-control-unavailable` remedy, includes "unlock or reconnect", excludes "host transport failed".

## Local Verification

- `.venv/bin/python -m pytest tests/unit/test_mcp_action_actions.py -q` → **135 passed**
- `.venv/bin/python -m pytest tests/unit/test_mcp_action_*.py -q` → **612 passed**
- Deterministic reproduction (a301-11120 bridge context): `validate_default_printer("DummyPrinter")` now returns
  `… error:windows-mcp-control-unavailable — the target desktop control is unavailable (machine locked or no interactive session); unlock or reconnect it (console/RDP), then retry. The lane and bridge are up — this is not a transport failure.` (previously `… host transport failed`).

## Deviations from Assessment

None — the applied change is the assessment's preferred remediation (classify `CONTROL_UNAVAILABLE` in `_invoke`, keep the lane-unavailable branch and generic fallback intact).

## Follow-ups

- **Ship it**: the running sidecar still has the pre-fix `actions.py`; hot-patch or `deploy redeploy` to make the honest message live (see the live-availability note below).
- **The action still cannot run** while a301-11120's desktop control is unavailable — the fix improves the diagnosis, not the reachability. The operator/user must unlock or reconnect that machine for the action to proceed.
- Consider logging the raw `CONTROL_UNAVAILABLE` state code to the audit (the current audit only records the sanitized reason) so the recurring errors can be confirmed as control-unavailable vs genuine transport outages.
