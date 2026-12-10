# Bug Assessment: Word write fails with old "(Empty)" envelope — duplicate of the already-fixed, not-yet-deployed defect

- **Slug**: the-office-lane-is-down-office-lane-unavailable-officemcp-is-unreachable
- **Created**: 2026-12-08
- **Source**: pasted text
- **Verdict**: invalid — duplicate (defect already fixed in source and verified; remaining work is deployment, not code)
- **Severity**: low (code item; the live user impact is environmental and active — see below)

## Report (verbatim)

> "I couldn't write to Word — the Office lane is down. Result: status error — office-lane-unavailable: OfficeMCP is unreachable (Empty)"

## Symptom

A Word write from an a301-11120 chat session failed at 2026-12-08T02:49:22Z with the old, misleading envelope (`OfficeMCP is unreachable (Empty)`) that blames the host's OfficeMCP service instead of the unreachable target machine. Expected: either the write executes on the requesting machine, or the post-fix honest envelope naming a301-11120's bridge — which exists in source but is not deployed.

## Reproduction

1. **The trigger is live**: OfficeMCP behind a301-11120's bridge is down at this moment — container probe at 02:52Z returns `Server disconnected without sending a response` (the bridge accepts TCP; nothing behind it answers). It was verified UP at 02:42Z, so the machine's service state regressed between 02:42Z and 02:49Z — consistent with the operator actively stopping/starting the task while investigating the (informational) `0x41301` status code.
2. **The container runs pre-fix code** — verified via `inspect.getsource(OfficeProxy._start_session)` inside `agentic-rag`: the bare `queue.Empty` still escapes; the verified fix exists only in the source tree.
3. Chat write from that machine → 10 s silent-bridge handshake → bare `queue.Empty` → old generic envelope. Matching audit row: `2026-12-08T02:49:22+00:00, operation=doc-write-v2, decision=error, target=a301-11120, duration_s=10.0`.

The "(Empty)" string itself is the fingerprint: the current source **cannot** produce it (the fix removed `exc.__class__.__name__` from all four envelope sites and classifies handshake failures — verified by 1651 passing tests and a live classification check).

## Suspected Code Paths

All analyzed, fixed, and verified in the sibling bug — see `.specify/bugs/the-direct-word-office-lane-returned-an-error-office-lane-unavailable-officemcp-is-unreachable/` (assessment.md, fix.md, test.md):

- `src/agentic_rag_mcp/office_lanes/proxy.py` — `_start_session`/`_reader` (fixed: classified connect errors)
- `src/agentic_rag_mcp/server.py` — `_v2_unreachable_reason` + the four v2 envelope sites (fixed: target-named envelopes)

## Root Cause Hypothesis

Two stacked causes, both verified directly: (a) **environmental, active** — OfficeMCP on a301-11120 is not answering behind its bridge right now (service regression on the machine between 02:42Z and 02:49Z, likely fallout of the manual stop/start churn during the 0x41301 investigation); (b) **code, already fixed, not deployed** — the sidecar container predates the fix, so the user saw the old "(Empty)" wording that this morning's bug cycle eliminated in source. Confidence: **high** (container code inspected; lane probed; audit row matched within 2 minutes of the report).

## Proposed Remediation

**No new code change.** The defect is fixed and verified; `/speckit.bug.fix` has nothing to do here. The remaining actions are operational:

1. **Deploy the existing fix**: `.venv/bin/python -m agentic_rag_mcp.deploy redeploy` (publishes by explicit ID, never `deploy all`), then `deploy verify`. This is the step that has been pending since the fix landed and is the reason production still says "(Empty)".
2. **Restore OfficeMCP on a301-11120** (the live trigger): on the machine, check `schtasks /query /tn officemcp-server /v /fo list | findstr "Status"` (expect Running) and `netstat -ano | findstr :8888` (expect LISTENING); the task handover at ~02:40Z was proven healthy, so re-run the task if it was stopped during the 0x41301 investigation.
3. **Retest** a Word write from that machine's chat after both.

**Files likely to change**: none.

**Tests to add or update**: none — the existing regression suite (`tests/unit/test_office_v2.py::TestLaneUnavailableDiagnosis`) already pins the post-fix behavior; deployment can be confirmed with the deterministic probe from the sibling bug's test.md.

## Risks & Considerations

- The deploy briefly restarts the sidecar; in-flight chats during that window drop — pick a quiet moment.
- The machine's state has been churned repeatedly today; verify with a single probe rather than more stop/start cycles.
- nmgl-6130 still needs its installer run (WindowsMCP lane down there).
- The old code path cannot produce the *new* envelope, and the new code cannot produce "(Empty)" — so any future report containing "(Empty)" means the container is stale again.

## Open Questions

- [NEEDS CLARIFICATION: what happened on a301-11120 between 02:42Z (lane verified UP from the container) and 02:49Z (down) — was the officemcp-server task stopped/restarted while chasing the 0x41301 status code, or did the instance wedge?]
- [NEEDS CLARIFICATION: exact chat conversation/time of the user's pasted failure — the 02:49:22Z audit row is the only matching attempt.]
