# Bug Verification: Remote office-v2 failures now surface a classified, target-named error

- **Slug**: the-direct-word-office-lane-returned-an-error-office-lane-unavailable-officemcp-is-unreachable
- **Tested**: 2026-12-08
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The misleading envelope no longer occurs. Post-fix, an unreachable remote bridge yields a classified, machine-named error — verified live against the genuinely dead a301-11120 bridge during the fix phase, and now verified deterministically end-to-end through the real tool path (`build_server` → registry resolution → `_v2_route` → one-shot `OfficeProxy` → envelope → audit row). No regressions: 45 targeted tests and the full 1651-test battery pass at this exact code state.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix, live) | `OfficeProxy(base_url='http://a301-11120...:18888')` while the bridge was down (2026-12-08 ~10:12 local, fix phase) | pass | raised `ConnectionError: OfficeMCP bridge http://a301-11120.tvb-oa.tvb.org.hk:18888 did not answer within 10s — machine may be off, firewalled, or the bridge is not running` (was: bare `queue.Empty` → "(Empty)") |
| Reproduction (post-fix, deterministic full path) | `/tmp/kilo/repro_office_lane_bug_isolated.py` — `doc_write_v2` via `server.call_tool` with an isolated registry (a301-11120 → dead office bridge) + isolated audit | pass | tool returns the new envelope; audit row `decision=error, operation=doc-write-v2, target=a301-11120` written correctly |
| New / updated tests | `.venv/bin/python -m pytest tests/unit/test_office_v2.py -q` | pass | 38 passed (34 pre-existing + 4 new `TestLaneUnavailableDiagnosis`) |
| Regression suite (targeted) | `.venv/bin/python -m pytest tests/unit/test_office_v2.py tests/contract/test_mcp_contract.py -q` | pass | 45 passed in 46.3s |
| Regression suite (full battery) | `.venv/bin/python -m pytest tests/unit tests/contract -q` | pass | 1651 passed in 7m01s (run in the fix step at this identical code state — no source changes since) |
| Lint | `.venv/bin/python -m ruff check <3 changed files>` | pass (with pre-existing findings) | 2 × I001 in `server.py` nested import blocks pre-date the fix (present at git HEAD, outside all changed lines); left untouched deliberately — changed lines are clean |

## Output Excerpts

Deterministic reproduction — the exact tool result the agent now relays:

```json
{"status": "error", "reason": "error:office-lane-unavailable — a301-11120's OfficeMCP bridge (http://127.0.0.1:18888/sse) is unreachable: OfficeMCP bridge http://127.0.0.1:18888 connection failed: [Errno 111] Connection refused. The requesting machine may be powered off or its AGI Client bridge isn't running — power it on / check the bridge, then retry; nothing ran on any machine"}
```

(Note: the office bridge URL is *derived* per the spec-053 port convention — `office_bridge_url()` maps the registry host to `:18888` — which is the URL the proxy actually dialed.)

```
AUDIT ROW: {"ts": "2026-12-08T02:22:47+00:00", "decision": "error", "operation": "doc-write-v2", "target": "a301-11120"}
45 passed, 11 warnings in 46.32s
```

## Residual Risks

- **Probe incident (disclosure)**: the first verification attempt executed the reproduction against the *live* registry at a moment when a301-11120 had just come online (its bridge answered HTTP 200/202 after being dead all morning). A real `tools/call` RunPython was sent to it. Whether the write executed or the spec-053 machine-identity gate refused it is **indeterminate** — the probe then crashed appending to the real audit file (`PermissionError`: the host user cannot write the container-owned `audit.jsonl`), losing the tool result. If it executed, a stray `C:\OfficeMCP\bug-verify-probe.docx` and an open Word window exist on a301-11120 — the operator should check with that machine's user and remove the file; if the gate refused, that is new evidence for the assessment's DHCP-inheritance open question. No further live probes were run after this; the deterministic reproduction replaced them.
- The fix is **not yet in the running sidecar container** — `deploy redeploy` (publish by explicit ID) is required before chat traffic sees the new envelope.
- The environmental triggers remain: a301-11120 answered ICMP-but-no-TCP earlier today and both clients' bridges were unreachable from the host; this fix corrects the failure *message*, not the reachability (operator checks listed in fix.md Follow-ups).
- The live symptom is currently not reproducible end-to-end against the real machine (it powered on ~10:19 local and its bridge now answers); the reproduction-equivalent used an isolated registry with a guaranteed-refused office bridge.
- The Dify agent-relay/chat-rendering layer was not exercised (no renderer change was made — the agent relays the tool `reason` verbatim).

## Recommendation

Close the bug — verified. The old "(Empty)"-style envelope is gone at every layer exercised (proxy, tool, envelope, audit), the classified replacement names the machine, its bridge, and the right remedy, and nothing else regressed. Before closing: run `.venv/bin/python -m agentic_rag_mcp.deploy redeploy` to ship it, and complete the two operator follow-ups from fix.md (check a301-11120 for the stray probe document; check both clients' bridge tasks and host-scoped firewall rules against the host's current IP 10.161.141.94).
