# Bug Assessment: Set-default-printer MCP-action fails with misleading "host transport failed"

- **Slug**: set-default-printer-office-mcp-fail-come-back-again
- **Created**: 2026-12-08
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: medium

## Report (verbatim)

> "set default printer office-mcp fail come back again"

## Symptom

The "set default printer" MCP-action (specs 047-048, `windows_default_printer`) fails on the remote fleet client a301-11120 with `reviewed MCP-Action request was not executed. Windows printer validation failed or returned malformed structured output. host transport failed`. It recurs (the report's "come back again" is literal: the audit shows 17 `error` mcp-action rows for a301-11120 vs 21 `executed`). Expected: either the printer validates and the action proceeds, or — when it genuinely can't run — an honest message that names the actual cause.

## Reproduction

1. From a chat session originating at a301-11120, request "set my default printer to X" (the mcp_action `windows_default_printer` flow).
2. The draft's read-only validation calls `call_tool("PowerShell", {command: <printer script>, timeout: 30}, "mcp-action-windows-default-printer", audit=None)` against the resolved remote bridge (`http://a301-11120.tvb-oa.tvb.org.hk:18800/sse`).
3. The WindowsMCP service on a301-11120 returns a **tool error** for PowerShell: `error:windows-mcp-tool-error — {"code": "CONTROL_UNAVAILABLE", "status": {"state": "unavailable", "generation": 452, "wait_seconds": 0.0}}`.
4. `mcp_action._invoke` collapses that into `_ActionError("host transport failed")` → the audit records `windows_default_printer:error: … host transport failed`.

Reproduced deterministically: `ReviewedActions().validate_default_printer("DummyPrinter")` with the a301-11120 bridge context → `{status:error, reason:"Windows printer validation failed … host transport failed"}`; the underlying `call_tool` returned `status:"error", reason:"error:windows-mcp-tool-error — {"code":"CONTROL_UNAVAILABLE", …}"`.

## Suspected Code Paths

- `src/agentic_rag_mcp/mcp_action/actions.py:295-301` (`_invoke`) — `if lane_reason and "windows-mcp-lane-unavailable" in lane_reason` special-cases only the connection-outage case; **every other failure** (including the meaningful tool-level `CONTROL_UNAVAILABLE`) falls through to `raise _ActionError("host transport failed")`. This is the masking defect.
- `src/agentic_rag_mcp/mcp_action/actions.py:683-700` (`validate_default_printer`) — catches the `_ActionError` and produces `_validation_failure("… host transport failed")`.
- `src/agentic_rag_mcp/windows_mcp/client.py:289` (`call_tool`) — routes via `_bridge_url.get() or BRIDGE_SSE_URL`; the `CONTROL_UNAVAILABLE` arrives as a tool error, not a connection error, so `_unavailable` (which would produce `windows-mcp-lane-unavailable`) is not triggered.

## Root Cause Hypothesis

Two stacked causes:
1. **Trigger (environmental, recurring)**: the WindowsMCP service on a301-11120 reports `CONTROL_UNAVAILABLE` for the `PowerShell` tool — the target desktop's control (UI automation and the gated tool set) is unavailable, i.e. the machine is locked / has no active interactive session (RDP disconnected, user logged off, screen off), or a control lock is held. This is not a transport outage; the lane and bridge are up (the gateway lists the tools; the bridge streams). The desktop control is simply unavailable.
2. **Defect (code, valid)**: `mcp_action._invoke` masks this as generic "host transport failed" because it only distinguishes the `windows-mcp-lane-unavailable` connection case. The real `CONTROL_UNAVAILABLE` state — which has a totally different remedy (unlock / reconnect the desktop, not restart the WindowsMCP service) — is invisible to the user and the operator.

Confidence: **high** (the `CONTROL_UNAVAILABLE` tool error was captured directly, and the masking path in `_invoke` is confirmed).

## Proposed Remediation

**Preferred**: classify non-transport tool errors in `_invoke` so a meaningful `CONTROL_UNAVAILABLE` (or similar service-state code) surfaces with a targeted remedy instead of the generic transport wording. Shape: when `call_tool` returns `status == "error"` with a `windows-mcp-tool-error` reason that contains a service-state code, raise an `_ActionError` with a sanitized, actionable reason, e.g.:

> `error:windows-mcp-control-unavailable — the target desktop control is unavailable; unlock / reconnect the machine (RDP or console), then retry. The lane and bridge are up; this is not a transport failure.`

Keep the existing `windows-mcp-lane-unavailable` (connection) branch as-is, and keep `host transport failed` only for genuinely-unclassifiable transport errors. The `_ActionError` contract already routes the reason through `_action_detail` (sanitized, no host text).

**Alternatives**:
- Don't gate read-only printer validation behind desktop control — if the WindowsMCP service allowed `CONTROL_UNAVAILABLE` for non-UI reads, the validation could proceed. This is a WindowsMCP-service design question; not a sidecar-side fix.
- Surface the raw `CONTROL_UNAVAILABLE` code to the user — less friendly; prefer the sanitized remedy wording above.

**Files likely to change**:
- `src/agentic_rag_mcp/mcp_action/actions.py` (`_invoke`)
- `tests/unit/test_mcp_action_*.py` (add a case for the `CONTROL_UNAVAILABLE` classification)

**Tests to add or update**:
- Unit: when `call_tool` returns a `windows-mcp-tool-error` with `CONTROL_UNAVAILABLE`, `_invoke` raises/returns the control-unavailable remedy (not `host transport failed`).
- Unit: the `windows-mcp-lane-unavailable` connection case still yields the existing lane-recovery reason (no regression).

## Risks & Considerations

- The action legitimately cannot run while the target desktop control is unavailable — the fix improves the *message*, not the reachability. The operator should still unlock/reconnect a301-11120 (or the user should, from that machine) for the action to succeed.
- Keep the audit decision semantics (error) unchanged; only the `reason` wording becomes more honest.
- Do not leak raw WindowsMCP service JSON into the user-facing reason (sanitize, per the `_ActionError` contract) — keep the state code internal if needed.

## Open Questions

- [NEEDS CLARIFICATION: why is a301-11120's desktop control unavailable at 08:16-08:23Z — is the machine locked, the RDP/console session disconnected, or was it mid-reboot? An operator check on the machine (session state) would confirm the exact trigger.]
- [NEEDS CLARIFICATION: whether the recurring 17 errors all stem from CONTROL_UNAVAILABLE/locked states or whether some are genuine transport outages — the audit reason only records the masked "host transport failed", so the underlying codes are lost.]
