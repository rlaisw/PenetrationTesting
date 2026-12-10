# Bug Verification: USER_CONTROL deferral surfaces the honest remedy, not "host transport failed"

- **Slug**: a301-11120-mcp-connection-fail
- **Tested**: 2026-12-08
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The masking is gone. The exact failure path from the assessment — `call_tool` returning the consent-exhaustion `_DEFERRAL` envelope — now yields the honest `windows-mcp-deferred-user-active` remedy ("answer the prompt on the machine or ask again in a few seconds — the connection is fine"), confirmed in both the source test suite and the live hot-patched container. No regressions: the live machine path still executes (`Response: ok`), and all 613 mcp_action tests pass.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix, live container) | monkeypatched `call_tool` inside `agentic-rag` returning the real `_DEFERRAL` envelope → `validate_default_printer` | pass | `deferral-remedy: True \| host-transport-failed: False \| connection-fine: True` — the live (hot-patched) code produces the honest remedy |
| New / updated tests | `.venv/bin/python -m pytest tests/unit/test_mcp_action_actions.py tests/unit/test_mcp_action_tool.py -q` | pass | 204 passed, incl. `test_validation_error_distinguishes_user_control_deferral_from_transport` (uses the imported `_DEFERRAL` constant) |
| Regression suite | `.venv/bin/python -m pytest tests/unit/test_mcp_action_*.py -q` | pass | 613 passed (fix step, identical code state) |
| Live-path health (no regression from container restart) | direct `call_tool('PowerShell', …)` against a301-11120's bridge | pass | `ok — Response: ok, Status Code: 0` |
| Lint | `ruff check` on both changed files | pass | "All checks passed!" |

## Output Excerpts

```
container(live): deferral-remedy: True | host-transport-failed: False | connection-fine: True
live machine after restart: ok | Response: ok  Status Code: 0
204 passed in 1.39s
All checks passed!
```

## Reproduction scope (stated plainly)

The live USER_CONTROL consent-wait itself (a desktop user staying active while the approval prompt sits unanswered) is user-dependent and cannot be forced on demand from the server. What was exercised is the automated equivalent of the assessment's reproduction steps 3-4: the real `_DEFERRAL` payload (imported from `windows_mcp.client`, the exact string `call_tool` returns at consent exhaustion, client.py:323) driven through the live container's `_invoke` classification — the same code path the 08:48:25 failure took, minus the human at the desktop. The unit test locks the same path with the same constant.

## Residual Risks

- The deferral is honest behavior: the action still cannot run while the desktop approval prompt is unanswered — the fix names the real remedy; it does not change reachability.
- The classification still matches reason-string markers (`windows-mcp-lane-unavailable`, `CONTROL_UNAVAILABLE`, `USER_CONTROL`); a future `call_tool` structured `kind` field (fix.md follow-up) would remove the substring brittleness.
- The running container is hot-patched; a later `deploy redeploy` rebuilds from source (which contains the fix) — no divergence risk, but the hot-patch isn't durable across a container recreate until then.

## Recommendation

Close the bug — verified. The reported "mcp connection fail" was a masked USER_CONTROL deferral; the connection was and remains healthy (live probe `ok`), and the same deferral now produces an honest, actionable message in both source and the running sidecar. The user should simply retry the printer request in chat and answer the approval prompt on the desktop if one appears.
