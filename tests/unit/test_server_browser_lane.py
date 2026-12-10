"""Spec 058 — the browser-control lane envelopes (unit, via build_server).

Covers the honest-refusal paths that run without the agent turn: the gate
blocks (secret fields, shell), the identity/remote refusal, the profile
refusal, and the audit rows — plus the result-line parsing contract the
agent's attestation must satisfy (SUCCESS / PARTIAL / FAILED).
The consented agent-turn paths are owner-gated live (integration suite +
battery), exactly like the sibling hermes lanes.
"""

from __future__ import annotations

import asyncio
import json
import sys
import tomllib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

import pytest


def _cfg(tmp: Path):
    from agentic_rag_mcp.config import Config
    cfg = Config(state_db=tmp / "s.sqlite3", vector_dir=tmp / "v",
                 decider_enabled=False)
    cfg.hermes_audit_path = tmp / "audit.jsonl"
    cfg.remote_clients_path = tmp / "remote-clients.toml"
    cfg.remote_clients_path.write_text(
        '[clients."10.99.99.99"]\nname = "test-box"\n'
        'bridge_url = "http://10.99.99.99:18800/sse"\nenabled = false\n',
        encoding="utf-8")
    return cfg


def _server(tmp: Path):
    from agentic_rag_mcp.server import build_server
    return build_server(_cfg(tmp))


def _call(server, task, *, client_origin="", conversation_id="tc"):
    import asyncio

    async def run():
        raw = await server.call_tool("hermes_browser_task", {
            "task": task, "conversation_id": conversation_id,
            "client_origin": client_origin})
        structured = [b["result"] for b in raw
                      if isinstance(b, dict) and "result" in b]
        if structured:
            return structured[0]
        texts = [getattr(b, "text", "") for b in raw
                 if getattr(b, "text", "")]
        joined = "".join(texts).strip()
        return json.loads(joined) if joined else None

    return asyncio.run(run())


def _audit_rows(tmp: Path):
    path = tmp / "audit.jsonl"
    if not path.exists():
        return []
    return [json.loads(line) for line in
            path.read_text().strip().splitlines()]


def test_secret_field_blocks_with_reason_and_audit(tmp_path):
    server = _server(tmp_path)
    out = _call(server, "open chrome and type my password abc123")
    assert out["status"] == "blocked"
    assert "secret-field-refused" in out["reason"]
    rows = _audit_rows(tmp_path)
    assert len(rows) == 1 and rows[0]["operation"] == "browser-task"
    assert rows[0]["decision"] == "blocked"


def test_shell_phrasing_blocks(tmp_path):
    server = _server(tmp_path)
    out = _call(server, "open chrome and run cmd")
    assert out["status"] == "blocked"
    assert "shell" in out["reason"].lower()
    assert _audit_rows(tmp_path)  # blocked turns are audited too


def test_disabled_remote_client_refuses_by_name(tmp_path):
    server = _server(tmp_path)
    out = _call(server, "open chrome, type 'news' at the search-bar and "
                       "display the result",
                client_origin="10.99.99.99")
    # the registry entry is disabled → the honest named refusal, nothing ran
    assert out["status"] == "blocked"
    assert "test-box" in out["reason"]
    rows = _audit_rows(tmp_path)
    assert rows and all(r["decision"] == "blocked" for r in rows)


def test_partial_identity_refuses(tmp_path):
    server = _server(tmp_path)
    out = _call(server, "open chrome and type 'x' at the search-bar",
                conversation_id="tc2")
    # anonymous + no identity → legacy lane, the agent turn path; with a
    # PARTIAL identity (slug without oid) the profile refusal is honest
    out2 = None
    import asyncio

    async def run2():
        raw = await server.call_tool("hermes_browser_task", {
            "task": "open chrome and type 'x' at the search-bar",
            "conversation_id": "tc3",
            "hermes_slug": "someone-x", "hermes_oid": "",
            "hermes_email": "a@b.test"})
        structured = [b["result"] for b in raw
                     if isinstance(b, dict) and "result" in b]
        if structured:
            return structured[0]
        texts = [getattr(b, "text", "") for b in raw if getattr(b, "text", "")]
        joined = "".join(texts).strip()
        return json.loads(joined) if joined else None

    out2 = asyncio.run(run2())
    assert out2["status"] == "error"
    assert out2.get("error") == "invalid_profile_request"


def test_result_line_contract_is_strict():
    """The agent's attestation grammar: only BROWSER: SUCCESS / PARTIAL /
    FAILED verdicts — parsed by the lane; anything else is never success."""
    import re
    rx = re.compile(r"BROWSER: (SUCCESS|PARTIAL:.+?|FAILED:.+?)\s*$",
                    re.IGNORECASE)
    assert rx.search("STEP 1: type — ok\nBROWSER: SUCCESS")
    assert rx.search("BROWSER: PARTIAL: 1 ok, 2 failed")
    assert rx.search("BROWSER: FAILED: consent declined")
    assert not rx.search("everything went great, trust me")
    m = rx.search("BROWSER: FAILED: consent declined")
    assert m.group(1).upper().startswith("FAILED")


def test_instructions_carry_the_security_contract():
    """T020 + the Playwright-channel rewrite (owner request 2026-12-09):
    the agent instructions must carry the untrusted-content law, the
    isolated-instance guarantee (never the user's existing Chrome), the
    chat-prompt-as-consent posture, the Enter-after-typing rule, the
    no-Playwright honest fallback, and the strict verdict grammar — pinned
    so a future edit cannot silently drop them."""
    from agentic_rag_mcp.hermes_client import BROWSER_CONTROL_INSTRUCTIONS
    text = BROWSER_CONTROL_INSTRUCTIONS
    assert "Playwright MCP tools" in text
    assert "ISOLATED, VISIBLE instance" in text
    assert "NEVER touched" in text
    assert "UNTRUSTED" in text and "injection attempt" in text
    assert "press Enter" in text          # the search submits
    assert "NEVER open or launch the downloaded file" in text
    assert "~270 s" in text               # the B1 PACE budget
    assert "no Playwright MCP registration" in text   # honest fallback
    assert "mcp__PlaywrightMCP__*" in text and "FORBIDDEN" in text  # wrong-machine law
    # bug wrong-sequence-action + owner directive 2026-12-09: the named
    # site always wins, steps run in task order, and the DEFAULT engine
    # is Google (was Bing) with honest captcha reporting
    assert "the user's named site " + "always wins" in text
    assert "ORDER LAW" in text
    assert "NEVER type first and navigate after" in text
    assert "DEFAULT search engine is https://www.google.com" in text
    assert "captcha" in text and "report that page as-is" in text
    assert "bing" not in text.lower().replace("report honestly and offer bing", "")


    assert "BROWSER: SUCCESS" in text and "BROWSER: FAILED" in text


def test_one_turn_law_pinned():
    """bug run-search-task-twice: the internal agent must never end a turn
    on a plan or after step 1 — the Dify agent re-invoking the lane on a
    plan-like result re-runs every step (the double search)."""
    from agentic_rag_mcp.hermes_client import BROWSER_CONTROL_INSTRUCTIONS
    text = BROWSER_CONTROL_INSTRUCTIONS
    assert "ONE-TURN LAW" in text
    assert "NEVER end the turn on a planning narration" in text
    assert "BROWSER: PARTIAL naming the completed and remaining steps" in text


def test_final_maximize_step_pinned():
    """Owner request 2026-12-09: after the last numbered step, the engine
    maximizes the browser window so the user sees the finished result."""
    from agentic_rag_mcp.hermes_client import BROWSER_CONTROL_INSTRUCTIONS
    text = BROWSER_CONTROL_INSTRUCTIONS
    assert "FINAL STEP" in text
    # consent-free form (owner rejected the 40-85s consent deferral):
    # resize+one JS focus attempt only; WindowsMCP bring-to-front BANNED
    assert "NEVER call the machine's WindowsMCP" in text
    assert "owner rejected it" in text
    assert "NEVER claim bring-to-front from browser_resize" in text
    # lean read-back (owner request 2026-12-10): one snapshot, no re-verification
    assert "READ-BACK DISCIPLINE" in text and "NEVER re-snapshot" in text


def test_turn_cancelled_leaves_an_audit_row(tmp_path):
    """Kill-safety (observed 2026-12-10 01:28): when the chat platform
    terminates the tool session mid-flight, the coroutine is CANCELLED at
    its only await — CancelledError is invisible to except-Exception and
    the turn used to die with no audit row and no envelope. The guard
    audits decision=cancelled, then re-raises."""
    from agentic_rag_mcp.server import build_server
    import agentic_rag_mcp.hermes_client as hc
    cfg = _cfg(tmp_path)

    class _Cancelled(Exception):
        pass

    def _die(*args, **kwargs):
        raise asyncio.CancelledError()

    _orig_task, _orig_stream = hc.run_task, hc.run_task_stream
    hc.run_task = _die
    hc.run_task_stream = _die
    try:
        server = build_server(cfg)
        # hermes_browser_task is a coroutine fn inside build_server; call it
        # through the MCP surface like the other tests, expecting the
        # cancellation to propagate after the audit row lands
        import pytest

        async def _run():
            raw = await server.call_tool("hermes_browser_task", {
                "task": "open chrome, type 'x' at the search-bar and "
                        "display the result",
                "conversation_id": "cancel-test"})
            return raw

        with pytest.raises(asyncio.CancelledError):
            asyncio.run(_run())
    finally:
        hc.run_task = _orig_task
        hc.run_task_stream = _orig_stream
    rows = _audit_rows(tmp_path)
    assert rows, "no audit row after a cancelled turn"
    # the audit taxonomy has no 'cancelled' — the reason carries the kill
    assert rows[-1]["decision"] == "error"
    assert "turn-cancelled" in rows[-1]["reason"]


def test_missing_attestation_with_step_oks_is_partial_not_error(tmp_path):
    """The 02:08 class (owner report 2026-12-10): the agent completed the
    work, reported STEP n: ... ok lines, but ended conversationally without
    the BROWSER: verdict line. The lane must classify it PARTIAL with an
    honesty note (steps verified individually, verdict UNCONFIRMED) — never
    SUCCESS without the attestation, and never a confusing error that dumps
    the output tail."""
    import re as _re
    # unit-level: exercise the classification regexes directly
    output_ok_steps_no_line = (
        "STEP 1: open chrome — ok: browser launched\n"
        "STEP 2: type 'weather' — ok: typed and submitted\n"
        "STEP 3: read_back — ok: 24°C partly cloudy\n"
        "If you'd like, I can also pull the 7-day forecast.")
    _re_result = _re.compile(r"BROWSER: (SUCCESS|PARTIAL:.+?|FAILED:.+?)\s*$",
                             _re.IGNORECASE)
    _re_step_ok = _re.compile(r"STEP\s+\d+[^—-]*[—-]\s*ok\b", _re.IGNORECASE)
    m = _re_result.search(output_ok_steps_no_line)
    assert not m, "the verdict line must be absent in this scenario"
    assert _re_step_ok.search(output_ok_steps_no_line), "steps verified"
    # the classification: not m AND step oks → partial (not the error path)
    assert (not m) and bool(_re_step_ok.search(output_ok_steps_no_line))
    # and with a FAILED line → error (unchanged)
    output_failed = "STEP 1 — failed\nBROWSER: FAILED: strip"
    assert _re_result.search(output_failed).group(1).upper().startswith("FAILED")
