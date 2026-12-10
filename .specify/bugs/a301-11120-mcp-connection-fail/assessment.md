# Bug Assessment: "a301-11120 MCP connection fail" is a masked USER_CONTROL deferral

- **Slug**: a301-11120-mcp-connection-fail
- **Created**: 2026-12-08
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: medium

## Report (verbatim)

> "a301-11120 mcp connection fail"

## Symptom

Chat actions targeting a301-11120 fail with `host transport failed`, reading as a broken MCP connection. Reality (verified live at 08:49): the MCP connection is fully healthy — both bridges stream, the gateway per-client servers are registered, and a direct PowerShell tool call succeeds. The 08:48:25 failure the user reported (audit, `duration_s=73.5`) was a **USER_CONTROL consent deferral** on the target desktop, masked by `mcp_action._invoke` as generic "host transport failed" — the second instance of the same masking family (the first, `CONTROL_UNAVAILABLE`, was fixed an hour earlier).

## Reproduction

1. a301-11120's desktop control becomes available (user unlocks it — they were told to by the previous fix's remedy, and the 08:42:14 audit row shows that honest message reaching them live).
2. User retries "set default printer" in chat; the validation PowerShell call triggers the WindowsMCP **USER_CONTROL consent** on the target desktop (the service asks the desktop user to approve / defers while they are active).
3. `call_tool` retries the consent wait (bounded, `consent_attempts=8`); the desktop user stays active / the prompt goes unanswered; ~73.5 s elapses (the validation's CLIXML retry doubles the wait); retries exhaust → `{"status": "blocked", "reason": _DEFERRAL}` (`client.py:323`): *"blocked: the Windows-MCP service deferred the call while the desktop user is active (USER_CONTROL) — nothing ran; wait a few seconds and ask again"*.
4. `mcp_action._invoke` sees status != ok → not lane-unavailable → not CONTROL_UNAVAILABLE → `_ActionError("host transport failed")` → audit `08:48:25, decision=error, duration_s=73.5` — matching the user's report.

**Live counter-evidence (the connection is fine)**: a direct `call_tool('PowerShell', {'command': 'Write-Output ok'})` against a301-11120's bridge succeeds right now (`Response: ok, Status Code: 0`); both bridges stream endpoint events from the container; the audit shows the 08:42:14 attempt already surfacing the previous fix's honest control-unavailable message live.

## Suspected Code Paths

- `src/agentic_rag_mcp/mcp_action/actions.py` — `_invoke`'s classification chain (lane-unavailable branch, CONTROL_UNAVAILABLE branch added by the previous fix, then the generic `raise _ActionError("host transport failed")` fallback): the fallback still swallows the deferral.
- `src/agentic_rag_mcp/windows_mcp/client.py:180-183` — the honest `_DEFERRAL` text.
- `src/agentic_rag_mcp/windows_mcp/client.py:323` — consent-exhaustion returns `{"status": "blocked", "reason": _DEFERRAL}`.

## Root Cause Hypothesis

The WindowsMCP USER_CONTROL consent-wait exhaustion produces an honest, actionable deferral (desktop user active / approval prompt unanswered — "nothing ran; wait a few seconds and ask again"), but `mcp_action._invoke` collapses every failure that is neither `windows-mcp-lane-unavailable` nor `CONTROL_UNAVAILABLE` into the generic `host transport failed`, so the user is told their MCP connection is broken when the actual remedy is to answer the desktop prompt or simply retry. Confidence: **high** — the 73.5 s duration matches the consent-retry pattern, the `_DEFERRAL` envelope is confirmed at `client.py:323`, and the live probe proves the transport is healthy.

## Proposed Remediation

**Preferred**: add a third classification branch to `_invoke`, mirroring the previous two — when the returned reason contains the deferral marker (`USER_CONTROL` / the `_DEFERRAL` phrasing), raise an actionable `_ActionError` with a sanitized remedy, e.g.:

> `error:windows-mcp-deferred-user-active — the target desktop deferred the request while its user is active (an approval prompt may be waiting); nothing ran; answer the prompt on the machine or ask again in a few seconds. The connection is fine.`

Keep `host transport failed` only for genuinely unclassifiable errors. This completes the classification family (lane outage → service down; control unavailable → desktop locked; user-active deferral → prompt/retry).

**Alternatives**:
- Have `call_tool` return a typed status code field (e.g. `kind: "deferral"`) instead of reason-string matching — cleaner but a cross-lane refactor; the string-marker style matches the two existing branches and is the minimal change.
- Re-attempt the validation automatically after a short delay — wrong fix: the consent exhaustion is already bounded by design; retrying doubles the wall time for a chat answer.

**Files likely to change**:
- `src/agentic_rag_mcp/mcp_action/actions.py` (`_invoke`)
- `tests/unit/test_mcp_action_actions.py`

**Tests to add or update**:
- Unit: mocked `call_tool` returning the `_DEFERRAL` blocked envelope → validation surfaces the `windows-mcp-deferred-user-active` remedy; assert "host transport failed" absent.
- Regression: the lane-unavailable and CONTROL_UNAVAILABLE branches still classify as before.

## Risks & Considerations

- The deferral is honest behavior — the action cannot run while the desktop prompt is unanswered; the fix improves the message, not the reachability.
- String-matching on the reason is mildly brittle (the `_DEFERRAL` text is defined in `client.py` — import or mirror the marker constant to keep them in sync).
- The audit reason is sanitized; consider recording the underlying kind (deferral vs control vs transport) as a structured field in a future pass so recurring-failure analysis doesn't require string parsing.

## Open Questions

- [NEEDS CLARIFICATION: whether RLWC145 actually saw a USER_CONTROL approval prompt on a301-11120 at ~08:48 — the consent-deferral story is inferred from the 73.5 s duration and the confirmed `_DEFERRAL` path; a machine-side observation would confirm it directly.]
- [NEEDS CLARIFICATION: whether the 73.5 s was one validation attempt's consent waits or two attempts (the CLIXML retry) — cosmetic to the diagnosis.]
