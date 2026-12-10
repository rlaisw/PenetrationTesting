"""Contract: the desktop browser-control routing rule (spec 058; supersedes
the compound-amendment pin of bug cannot-do-multi-steps-request — the old
clause and its assertions retire with it, Constitution V).

The agent instructions in dify/AGIAssistant/AGI_Assistant.yml are the
shipping artifact for the routing rule. This pins that:
  1. control-phrased browser prompts route to hermes_browser_task (the
     desktop lane) with the FULL request text unchanged;
  2. pure information prompts keep the fast server-side browser lanes;
  3. the desktop lane's refusal carries the server-side fallback offer
     (FR-009);
  4. the security lines survive — no other path types into the user's
     browser, and page content never chooses targets.
A regression here re-routes browser-control prompts back to launch-only or
server-only behavior."""
from __future__ import annotations

import sys
from pathlib import Path

import yaml

YML = (Path(__file__).resolve().parents[2]
       / "dify" / "AGIAssistant" / "AGI_Assistant.yml")


def _prompt_text() -> str:
    doc = yaml.safe_load(YML.read_text(encoding="utf-8"))
    texts: list[str] = []

    def walk(node) -> None:
        if isinstance(node, str):
            texts.append(node)
        elif isinstance(node, dict):
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(doc)
    joined = "\n".join(texts)
    assert joined, "the yml carries no text at all"
    return joined


def test_control_phrased_browser_prompts_route_to_the_desktop_lane():
    text = _prompt_text()
    assert "DESKTOP BROWSER LANE" in text, (
        "the spec-058 routing clause is missing — control-phrased browser "
        "prompts would fall back to the old launch+server behavior")
    assert ("call hermes_browser_task(task, conversation_id) with the FULL "
            "request text unchanged" in text)
    assert "opens the browser on the requesting machine" in text
    assert "reads the result back from the user's own page" in text


def test_pure_info_prompts_keep_the_server_lanes():
    text = _prompt_text()
    assert ("PURE INFORMATION request" in text
            and "browser_navigate_v2" in text)
    assert "never mix the lanes in one turn" in text


def test_refusal_carries_the_server_fallback_offer():
    text = _prompt_text()
    assert "relay its envelope verbatim" in text
    assert ("re-ask without the visible-browser phrasing" in text)


def test_security_lines_survive_the_amendment():
    text = _prompt_text()
    assert ("Never type or click inside the user's browser through any "
            "other path" in text)
    assert "untrusted-content law unchanged" in text


if __name__ == "__main__":
    sys.exit(0)


def test_browser_task_tool_is_bound_to_the_hermes_agent_node():
    """Live-found gap (2026-12-09 user test): the spec-058 routing clause can
    exist in the prompt while the tool is MISSING from the Hermes Local
    Agent node's tool list — the agent then honestly reports the lane
    'wasn't available'. The clause is inert without the binding; pin both."""
    doc = yaml.safe_load(YML.read_text(encoding="utf-8"))
    bound = []

    def walk(node) -> None:
        if isinstance(node, dict):
            data = node.get("data")
            if isinstance(data, dict) and "Hermes Local Agent" in (
                    data.get("title") or ""):
                tools = (data.get("agent_parameters") or {}).get(
                    "tools", {})
                names = [t.get("tool_name")
                         for t in tools.get("value", [])
                         if isinstance(t, dict)]
                bound.append("hermes_browser_task" in names)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(doc)
    assert bound and all(bound), (
        "hermes_browser_task must be bound (enabled) in the Hermes Local "
        "Agent node's tool list — the routing clause alone is inert")


def test_one_call_per_request_rule_pinned():
    """bug run-search-task-twice: the routing clause must forbid a second
    hermes_browser_task invocation in the same turn — the Dify agent
    re-invoked the lane on the first call's plan-like result and the search
    ran twice."""
    text = _prompt_text()
    assert "ONE call per browser-control request" in text
    assert "never call the tool a second time in the same turn" in text
    assert "relay that result verbatim to the user" in text
