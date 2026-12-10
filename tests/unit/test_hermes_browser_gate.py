"""Spec 058 — the desktop browser-control gate matrix (unit, pure).

Pins the P1 compound decomposition, every v1 verb, and every refusal /
ask-back rule from contracts/browser-task-lane.md and the spec's FRs.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src"))

from agentic_rag_mcp.hermes_browser_gate import (OP_ASK_BACK, OP_UNSUPPORTED,
                                                 gate_browser_task)


def _steps(v):
    return [(s.action, s.target, s.value) for s in v.steps]


def test_p1_compound_prompt_decomposes():
    v = gate_browser_task(
        "open chrome browser, type 'what is hong kong temperature today' "
        "at search-bar, then display the result")
    assert v.decision == "ok" and v.browser == "chrome"
    assert _steps(v) == [
        ("open", "chrome", None),
        ("type", "search bar", "what is hong kong temperature today"),
        ("read_back", None, None),
        ("maximize", None, None),
    ]
    # the sanitized directive is numbered and carries no prose fluff
    assert "1) open" in v.sanitized_task and "2) type" in v.sanitized_task


def test_p1_variant_quoted_type_without_bar_words():
    v = gate_browser_task("open chrome, type \"hong kong weather\" and "
                          "show me the result")
    assert v.decision == "ok"
    actions = [s.action for s in v.steps]
    assert "open" in actions and "type" in actions and "read_back" in actions


def test_followup_verbs_parse():
    v = gate_browser_task("click the first result")
    assert ("click", "first result", None) in _steps(v)
    v = gate_browser_task("scroll down")
    assert ("scroll", "down", None) in _steps(v)
    v = gate_browser_task("go back")
    assert ("navigate", None, "back") in _steps(v)
    v = gate_browser_task("open a new tab and go to https://example.com")
    actions = [s.action for s in v.steps]
    assert "new_tab" in actions and "navigate" in actions


def test_download_intent_parses():
    v = gate_browser_task("download this file")
    assert ("download", "this file", None) in _steps(v)


def test_page_readback_without_browser_or_open():
    v = gate_browser_task("what does this page say?")
    assert v.decision == "ok"
    assert ("read_back", None, None) in _steps(v)


def test_empty_task_asks_back():
    v = gate_browser_task("   ")
    assert v.decision == "blocked" and v.operation == OP_ASK_BACK


def test_shell_and_chaining_refused():
    v = gate_browser_task("open chrome and run powershell get-process")
    assert v.decision == "blocked" and v.operation == OP_UNSUPPORTED
    assert "shell" in v.reason.lower()
    v = gate_browser_task("open chrome | type hello")
    assert v.decision == "blocked" and "chained" in v.reason.lower()


def test_secret_fields_refused_before_any_step():
    for task in ("open chrome and type my password hunter2 in the page",
                 "type my credit card number at the search bar",
                 "enter the CVV on this page"):
        v = gate_browser_task(task)
        assert v.decision == "blocked", task
        assert "secret-field-refused" in v.reason, task
        assert not v.steps, task


def test_unrecognized_surface_asks_back_with_v1_list():
    v = gate_browser_task("open chrome and bookmark this page")
    # bookmarks are out of the v1 surface: no recognized action → ask-back
    assert v.decision == "blocked" and v.operation == OP_ASK_BACK
    assert "v1" in v.reason.lower() or "surface" in v.reason.lower()


def test_no_browser_named_still_acts_on_open_page():
    # a read-back on the already-open page needs no browser name
    v = gate_browser_task("what does this page show")
    assert v.decision == "ok"
    # but a bare open with no browser named asks which browser
    v = gate_browser_task("open the browser")
    assert v.decision == "ok" and v.browser in ("browser", "default browser")


def test_multiword_browser_and_default():
    v = gate_browser_task("open default browser and type 'news' at "
                          "the search-bar then display the result")
    assert v.decision == "ok"
    assert ("type", "search bar", "news") in _steps(v)


def test_named_site_comes_before_typing_in_step_order():
    """bug wrong-sequence-action: 'go to X THEN type' must emit
    navigate-then-type in the task's textual order — never the gate's
    construction order (type before navigate), which made the agent type
    on the wrong page."""
    v = gate_browser_task("open chrome, go to www.google.com then type "
                          "'hong kong temperature today' at the search bar, "
                          "display the result")
    assert [s.action for s in v.steps] == ["open", "navigate", "type",
                                           "read_back", "maximize"]
    assert v.steps[1].value == "www.google.com"
    assert v.steps[2].value == "hong kong temperature today"


def test_no_navigate_prompt_keeps_its_order():
    v = gate_browser_task("open chrome, type 'news' at the search-bar then "
                          "display the result")
    assert [s.action for s in v.steps] == ["open", "type", "read_back",
                                           "maximize"]


def test_multiple_actions_keep_textual_order():
    v = gate_browser_task("open chrome, click the first result, then scroll "
                          "down, then read this page")
    actions = [s.action for s in v.steps]
    assert actions.index("click") < actions.index("scroll") < \
        actions.index("read_back")


def test_bare_search_verb_parses_as_type():
    """bug missing-search-verb (owner report 2026-12-10): 'search "X" then
    display' produced no type step — the turn opened the browser and read
    back a blank page. The bare search/google verbs now parse as typing
    the query into the engine's search bar."""
    v = gate_browser_task("open chrome browser, search \"what is the "
                          "temperature in hong kong today\" then display "
                          "the result")
    assert ("type", "what is the temperature in hong kong today") in \
        [(s.action, s.value) for s in v.steps]
    assert [s.action for s in v.steps] == ["open", "type", "read_back",
                                           "maximize"]


def test_search_for_and_google_variants_parse():
    v = gate_browser_task("open chrome and search for \"hang seng index "
                          "today\"")
    assert any(s.action == "type" and s.value == "hang seng index today"
               for s in v.steps)
    v = gate_browser_task("open chrome browser, google \"weather "
                          "tomorrow\" and show me the result")
    assert any(s.action == "type" and s.value == "weather tomorrow"
               for s in v.steps)


def test_browser_opening_turns_get_maximize_as_last_step():
    """Owner request 2026-12-10, made deterministic after the agent skipped
    the instruction-level FINAL STEP (audit 02:24, maximize absent): every
    browser-opening turn ends with a numbered maximize step; read-back-only
    prompts (no open) don't."""
    v = gate_browser_task("open chrome browser, search \"hong kong "
                          "temperature today\" then display the result")
    assert v.steps[-1].action == "maximize"
    assert [s.action for s in v.steps] == ["open", "type", "read_back",
                                           "maximize"]
    v2 = gate_browser_task("what does this page say")
    assert "maximize" not in [s.action for s in v2.steps]
