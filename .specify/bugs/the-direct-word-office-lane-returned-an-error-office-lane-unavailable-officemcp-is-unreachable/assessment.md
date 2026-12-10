# Bug Assessment: Remote office-v2 write fails with misleading "OfficeMCP is unreachable" envelope

- **Slug**: the-direct-word-office-lane-returned-an-error-office-lane-unavailable-officemcp-is-unreachable
- **Created**: 2026-12-08
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: medium

## Report (verbatim)

> "Word write: failed. The direct Word/Office lane returned an error: office-lane-unavailable — OfficeMCP is unreachable"

## Symptom

A chat session originating from the registered fleet client **a301-11120** (10.161.92.34) asks for a Word write; `doc_write_v2` fails after ~10 s with `office-lane-unavailable — OfficeMCP is unreachable (Empty)`, and the answer tells the user the officemcp-server service is down. Expected (spec 053 remote-native): the write executes on the requesting machine's OfficeMCP bridge — or, when that machine/bridge is genuinely unreachable, an honest error that names **the target machine and its bridge**, not a generic "OfficeMCP service not running" that reads as if the *host's* OfficeMCP is down (it is up; the gateway lane and local v2 writes work).

## Reproduction

1. From a registered fleet client (e.g., a301-11120, registry IP 10.161.92.34) — or any machine holding that IP — whose AGI Client bridge (`:18888/sse`) is not answering (powered off, mid-boot, bridge task not running, or firewall drop), open the Chat UI and ask "create a Word document with …".
2. `doc_write_v2` resolves `client_origin` → registry IP-key hit → remote-native route to `http://a301-11120.tvb-oa.tvb.org.hk:18888/sse` (server.py `_v2_route`, :833).
3. `OfficeProxy._start_session` (proxy.py:530-546): the reader thread's `with self._sse` raises and is **swallowed** (`except Exception: self._endpoint = None`, proxy.py:549-552); the main thread waits `self._events.get(timeout=10)` → `queue.Empty` after ~10 s.
4. server.py's broad `except Exception` wraps it as the generic envelope with the leaked class name: `(Empty)` (server.py:2153-2157).

**Observed occurrences** (audit.jsonl, operation `doc-write-v2`, all `target: a301-11120`, duration 10.0–10.3 s): 2026-11-28T08:47Z (r4 bench), 2026-12-06T01:16Z, 2026-12-08T01:31Z, 01:32Z, 01:56Z. The lane is **not** broken overall: 14 remote v2 writes to a301-11120 and 4 to nmgl-6130 executed OK historically, and conversation f6a89280 failed at 01:16Z then succeeded at 01:18Z on 2026-12-06 — it recovers when the target bridge answers.

**Current target state** (probed 2026-12-08 ~01:50Z): `a301-11120.tvb-oa.tvb.org.hk` → 10.161.92.34, ICMP **up**, TCP :80/:18800/:18888 **dead**; nmgl-6130 answers :80 but :18800/:18888 dead too.

[NEEDS CLARIFICATION: who held 10.161.92.34 at each event — the machine itself (off/mid-boot) vs. a different machine inheriting the IP via DHCP (spec-053's amendment protects the registered machine from silent local-fallback, but not the reverse direction: an unregistered machine inheriting a registered IP gets silently routed to the dead client).]

## Suspected Code Paths

- `src/agentic_rag_mcp/office_lanes/proxy.py:530-552` — `_start_session` waits `self._events.get(timeout=10)` (the ~10 s flat cost and source of `queue.Empty`); `_reader` swallows the connect exception, so the cause (refused vs filtered vs connected-but-silent) is unobservable.
- `src/agentic_rag_mcp/server.py:2153-2157` (and the three sibling sites at :2202, :2280, :2340 for `doc_read_v2`/`xls_write_v2`/`ppt_write_v2`) — the envelope: generic local-lane wording, `exc.__class__.__name__` leaked as "(Empty)", remedy text points at the host's officemcp-server service even when the failure is a *remote client machine* being unreachable.
- `src/agentic_rag_mcp/server.py:817-831` — `_remote_refusal` (registry-refused path) already "names the machine and runs NOTHING anywhere (FR-006)" — the contrast that the office-lane-unavailable path lacks.
- `src/agentic_rag_mcp/server.py:833-852` — `_v2_route`: remote resolution picks `office_bridge_url()`; routing itself behaved correctly.

## Root Cause Hypothesis

The routing behaved correctly (remote-native v2, spec 053): the session originated from a301-11120's registry IP, so the write was sent to that machine's OfficeMCP bridge, which was unreachable at the time (machine powered off or mid-boot after the site power event; possibly its host-scoped firewall no longer matching the host's current source IP — see open questions). The **code defect** is in the failure envelope: `OfficeProxy` swallows the actual connect error in its reader thread and surfaces an anonymous `queue.Empty`, which server.py's broad `except` renders as a generic "OfficeMCP is unreachable (Empty) … until the officemcp-server service runs" — a message that (a) leaks an internal exception class, (b) names neither the target machine nor its bridge, and (c) misattributes the failure to the host's OfficeMCP service. This report exists precisely because that wording misled the user into believing the office lane was down. Confidence: **high** for the mechanism (fully traced in code + audit), **medium** for the day-of trigger (target machine state at each event).

## Proposed Remediation

**Preferred** — make the failure envelope honest and specific, two small changes:

1. `proxy.py`: capture the reader's exception (store it on the instance alongside `self._endpoint = None`) and re-raise a *classified* error from `_start_session` on queue timeout — `ConnectionRefused`-style (machine reachable, bridge not listening), connect-timeout (filtered/off), or connected-but-silent — including `self.base` in the message. This also drops the flat 10 s cost for instantly-refused connects.
2. `server.py` (all four v2 sites): branch the envelope on `target_host` — for remote targets emit e.g. `office-lane-unavailable — a301-11120's OfficeMCP bridge (http://…:18888) is unreachable; the requesting machine may be powered off or its AGI Client bridge isn't running — power it on / check the bridge, then retry`. Local targets keep the current wording. Remove `exc.__class__.__name__` from user-visible text; keep it in the audit `reason`.

**Alternatives**:

- Pre-flight TCP probe (2–3 s) before starting the SSE session — fails in sub-second and classifies refused vs filtered, at the cost of one extra connection per call.
- Message-only fix (no proxy propagation) — smallest diff, but keeps the 10 s flat cost and cannot distinguish failure modes.

**Files likely to change**:

- `src/agentic_rag_mcp/office_lanes/proxy.py`
- `src/agentic_rag_mcp/server.py`
- `tests/unit/test_office_v2.py`

**Tests to add or update**:

- Unit: proxy pointed at an instantly-refused endpoint raises a classified connection error (not bare `queue.Empty`).
- Unit: the v2 envelope for a remote target names the target machine and its bridge URL, omits the raw exception class, and keeps honest-refusal semantics (no fabricated success); local target keeps the existing text.
- Check and update any exact-string pins on these `reason` values in `tests/contract/test_mcp_contract.py`.

## Risks & Considerations

- Contract tests may pin the current envelope strings — update pins deliberately, keeping honesty guarantees intact.
- The chat answer relays the tool's `reason` (agent-side honest relay); the agent lane's own recovery rules ("do NOT restart the gateway…") are unrelated — remote turns must never fall back to `127.0.0.1` (spec 053), so no routing change is proposed.
- Audit rows are append-only; `reason` text changes are safe, but do not remove existing fields.
- If the trigger turns out to be DHCP-inherited IPs (unregistered machine holding a registered client's IP), that is a separate spec-053 resolution-policy gap — out of scope for this envelope fix, note for the operator.

## Open Questions

- [NEEDS CLARIFICATION: a301-11120's state at each failure — powered off vs on-with-bridge-down vs IP inherited by another machine. Operator check on the client: is the AGI Client bridge task running; does `netsh advfirewall firewall show rule` for 18800/18888 include the host's current IP 10.161.141.94?]
- [NEEDS CLARIFICATION: did the host's LAN IP change at today's reboot? Both registered clients' bridges are TCP-dead from the host while their machines answer ICMP/HTTP — a stale host address in every client's host-scoped firewall rules would produce exactly this, and would also explain nmgl-6130's :80-ok-but-bridges-dead.]
- [NEEDS CLARIFICATION: whether the 01:56Z chat genuinely originated on a301-11120 mid-boot, or from elsewhere holding 10.161.92.34.]
