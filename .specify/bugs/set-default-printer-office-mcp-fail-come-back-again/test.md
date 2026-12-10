# Bug Verification: Set-default-printer failure now surfaces the desktop-control remedy

- **Slug**: set-default-printer-office-mcp-fail-come-back-again
- **Tested**: 2026-12-08
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The misleading "host transport failed" envelope is gone. Against the real reproduction condition (a301-11120's WindowsMCP still reports `CONTROL_UNAVAILABLE`), `validate_default_printer` now returns the honest `windows-mcp-control-unavailable` remedy — confirmed from both the source tree and the live hot-patched sidecar container. All 135 mcp_action action tests pass; ruff is clean.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix, source) | `ReviewedActions().validate_default_printer("DummyPrinter")` with the a301-11120 bridge context | pass | returns `windows-mcp-control-unavailable: True`, `host transport failed: False` (was: `host transport failed`) |
| Reproduction (post-fix, live container) | same call via `docker exec agentic-rag` | pass | the hot-patched container returns the same honest remedy (`True` / `False`) — the fix is live in the running sidecar |
| New / updated tests | `.venv/bin/python -m pytest tests/unit/test_mcp_action_actions.py -q` | pass | 135 passed, incl. `test_validation_error_distinguishes_control_unavailable_from_transport` |
| Regression suite | `.venv/bin/python -m pytest tests/unit/test_mcp_action_*.py -q` | pass | 612 passed (run in the fix step, same code state) |
| Lint | `ruff check src/agentic_rag_mcp/mcp_action/actions.py` | pass | "All checks passed!" |

## Output Excerpts

```
source:        windows-mcp-control-unavailable: True | host transport failed: False
container(live): windows-mcp-control-unavailable: True | host-transport-failed: False
135 passed in 0.89s
All checks passed!
```

## Residual Risks

- The action **still cannot run** while a301-11120's desktop control is `CONTROL_UNAVAILABLE` — the fix corrects the diagnosis (unlock/reconnect the desktop, not restart the service); it does not change reachability. The operator/user must unlock or reconnect that machine for the action to proceed.
- The audit reason is sanitized (no raw `CONTROL_UNAVAILABLE` JSON); the raw state code is not recorded, so confirming all 17 recurring errors were control-unavailable (vs genuine transport outages) still requires the follow-up in fix.md.
- The running container is hot-patched; a later `deploy redeploy` will rebuild it from source (which has the fix) — no divergence risk, but the hot-patch is not durable across a container recreate until then.

## Recommendation

Close the bug — verified. The masking defect is fixed and confirmed live against the exact reproduction condition (a301-11120's `CONTROL_UNAVAILABLE`). The user now gets an honest, actionable message. The actual action will succeed once the target desktop is unlocked/reconnected.
