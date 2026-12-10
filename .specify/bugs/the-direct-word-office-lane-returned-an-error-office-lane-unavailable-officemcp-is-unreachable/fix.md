# Bug Fix: Remote office-v2 failures now surface a classified, target-named error

- **Slug**: the-direct-word-office-lane-returned-an-error-office-lane-unavailable-officemcp-is-unreachable
- **Fixed**: 2026-12-08
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

An unreachable office lane no longer surfaces a bare `queue.Empty` rendered as "OfficeMCP is unreachable (Empty) … until the officemcp-server service runs": `OfficeProxy._start_session` now classifies connect failures (refused vs connected-but-silent) with the bridge URL in the message, and all four office-v2 tools build their envelope via `_v2_unreachable_reason`, which names the remote machine and its bridge with a power-on/retry remedy and never leaks raw exception class names into user-visible text.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `src/agentic_rag_mcp/office_lanes/proxy.py` | modified | `_reader` captures the swallowed connect exception into `self._conn_error`; `_start_session` turns the handshake wait into a classified `ConnectionError` ("connection failed: \<cause\>" / "did not answer within Ns — machine may be off, firewalled, or the bridge is not running"), always naming `self.base`; handshake wait is now the module constant `_SSE_HANDSHAKE_TIMEOUT_S = 10.0` (test-patchable) |
| `src/agentic_rag_mcp/server.py` | modified | new module-level `_v2_unreachable_reason(exc, base_url, target_host, local_tail)`; the four v2 `except` blocks (doc_write_v2, doc_read_v2, xls_write_v2, ppt_write_v2) use it — remote targets name the machine + bridge with "power it on / check the bridge, then retry; nothing ran on any machine", local keeps the officemcp-service hint; `exc.__class__.__name__` removed everywhere (0 occurrences remain in the file) |
| `tests/unit/test_office_v2.py` | added tests | new `TestLaneUnavailableDiagnosis` class (4 tests) pinning both proxy classifications and both envelope variants |

## Diff Highlights (optional)

```python
# proxy.py — the swallowed reader exception is now observable:
except Exception as exc:  # noqa: BLE001 — the stream died; _ensure re-opens
    self._conn_error = exc   # classified by _start_session's handshake wait
    self._endpoint = None

# proxy.py — handshake failure is classified, never a bare queue.Empty:
except queue.Empty:
    if self._conn_error is not None:
        raise ConnectionError(
            f"OfficeMCP bridge {self.base} connection failed: "
            f"{self._conn_error}") from self._conn_error
    raise ConnectionError(
        f"OfficeMCP bridge {self.base} did not answer within "
        f"{int(_SSE_HANDSHAKE_TIMEOUT_S)}s — machine may be off, "
        "firewalled, or the bridge is not running") from None
```

```python
# server.py — the remote envelope names the machine (old: "(Empty)"):
if target_host:
    return (
        f"error:office-lane-unavailable — {target_host}'s OfficeMCP "
        f"bridge ({base_url}) is unreachable: {detail}. The requesting "
        "machine may be powered off or its AGI Client bridge isn't "
        "running — power it on / check the bridge, then retry; nothing "
        "ran on any machine")
```

## Tests Added or Updated

- `tests/unit/test_office_v2.py::TestLaneUnavailableDiagnosis::test_start_session_classifies_a_refused_connect` — a refused connect raises `ConnectionError` naming the bridge URL and the cause, not `queue.Empty`
- `tests/unit/test_office_v2.py::TestLaneUnavailableDiagnosis::test_start_session_names_a_silent_bridge` — connected-but-silent bridges get the "did not answer within Ns" classification with the honest cause list
- `tests/unit/test_office_v2.py::TestLaneUnavailableDiagnosis::test_remote_envelope_names_machine_and_bridge` — the remote envelope names the target machine, its bridge URL, the AGI-Client remedy, and contains no raw class names
- `tests/unit/test_office_v2.py::TestLaneUnavailableDiagnosis::test_local_envelope_keeps_service_hint_without_class_names` — local envelope keeps the officemcp-service hint; an exception with an empty message becomes "no diagnostic available", never "(RuntimeError)"

## Local Verification

- Commands run:
  - `.venv/bin/python -m pytest tests/unit/test_office_v2.py -q` → 38 passed (34 existing + 4 new)
  - `.venv/bin/python -m pytest tests/unit tests/contract -q` → **1651 passed** (7m01s, 0 failures)
  - `.venv/bin/python -m py_compile src/agentic_rag_mcp/server.py src/agentic_rag_mcp/office_lanes/proxy.py` → ok
- Manual check: constructed `OfficeProxy(base_url='http://a301-11120.tvb-oa.tvb.org.hk:18888')` against the genuinely dead bridge from the bug — now raises exactly `ConnectionError: OfficeMCP bridge http://a301-11120.tvb-oa.tvb.org.hk:18888 did not answer within 10s — machine may be off, firewalled, or the bridge is not running` (previously this was the bare `queue.Empty` behind "(Empty)").

## Deviations from Assessment

None — the applied change is the assessment's preferred remediation (proxy error propagation + target-branching envelopes; the optional pre-flight TCP probe alternative was not needed since classification is now possible at handshake failure).

## Follow-ups

- **Ship it**: the running sidecar container still has the pre-fix code — deploy with `.venv/bin/python -m agentic_rag_mcp.deploy redeploy` (publishes by explicit ID), then `.venv/bin/python -m agentic_rag_mcp.deploy verify`.
- **Environmental triggers remain** (out of code scope): a301-11120 currently answers ICMP but no TCP port, and nmgl-6130 answers :80 but not its bridges — operator should check on each client whether the AGI Client bridge task is running and whether its host-scoped firewall rules still include the host's current IP 10.161.141.94 (host IP may have moved via DHCP at today's reboot).
- **Spec-053 gap noted in the assessment**: an unregistered machine inheriting a registered client's IP via DHCP is silently routed to that client; a future spec round may want registry-side hostname re-verification on IP-key hit.
- `graphify update .` is due for the changed files; the watch-CLI refuses with the known `specs_036_skill_manager_contracts_readme` missing-node bug — use the graphify skill's manual `--update` runbook instead.
