"""Spec 058 — the Hermes desktop browser-control gate.

Pure intent classification + step decomposition for consented browser
control on the user's own machine (contracts/browser-task-lane.md §1-2,
data-model BrowserStep). One request decomposes into ordered, user-named
steps — open, type, click, navigate, scroll, new_tab, download, read_back —
each with a user-named target and (for typing) the quoted value. Secret
fields are refused before anything runs (FR-006); shell/chained phrasing is
refused; an unnamed browser or an unrecognized surface asks back honestly
with the v1 list. The verdict is the only signal that reaches the lane:
blocked verdicts never produce an agent call.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

OP_BROWSER_TASK = "browser-task"
OP_ASK_BACK = "ask-back"
OP_UNSUPPORTED = "unsupported"

_V1_SURFACE = ("open, type, click, navigate, scroll, new tab, download, "
               + "read back what the page shows")

_BROWSERS = {"chrome", "edge", "msedge", "firefox", "brave", "opera",
             "vivaldi", "safari", "browser"}
_DEFAULT_BROWSER = "default browser"

_RE_SHELL = re.compile(
    r"\b(powers?hell|pwsh|(?<!\.)cmd(\.exe)?|command[-\s]?(?:prompt|line)|terminal|bash)\b",
    re.IGNORECASE)
_RE_CHAINING = re.compile(r"[;|&]")
_RE_QUOTED = re.compile(r"'([^']+)'|\"([^\"]+)\"")
# secret surfaces are never typed (FR-006, data-model BrowserStep.value)
_RE_SECRET = re.compile(
    r"\b(password|passcode|pass\s?phrase|credential|secret\s?key|otp|"
    r"one[-\s]?time\s?code|pin\b|credit\s?card|card\s?number|cvv|cvc|"
    r"security\s?code)\b", re.IGNORECASE)
_RE_OPEN = re.compile(
    r"\b(open|launch|start)\s+(?:the\s+|my\s+|your\s+)?"
    r"((?:default\s+)?[a-z]+(?:\s+browser)?)", re.IGNORECASE)
_RE_TYPE = re.compile(
    r"\btype\s+'?\"?(?P<q>[^'\"]+)\"?'?\s*(?:at|in|into|on)\s+"
    r"(?:the\s+)?(?P<bar>(search[-\s]?bar|address[-\s]?bar|url[-\s]?bar|"
    r"search\s+box|omnibox))", re.IGNORECASE)
_RE_TYPE_BARE = re.compile(r"\btype\s+'?\"?(?P<q>[^'\"]+)\"?'?", re.IGNORECASE)
# bug missing-search-verb (owner report 2026-12-10): "search 'X' then
# display" never produced a type step — the verb alone wasn't recognized, so
# the turn opened the browser and read back a blank page without searching.
_RE_SEARCH = re.compile(
    r"\b(?:search(?:\s+for|\s+the\s+web\s+for)?|google)\s+"
    r"'?\"?(?P<q>[^'\"?]+)\"?'?(?=\s*(?:then|and|,|\.|$|display|show|tell|read))",
    re.IGNORECASE)
_RE_CLICK = re.compile(
    r"\bclick\s+(?:on\s+)?(?:the\s+)?(?P<target>.+?)(?=[,.]|$)",
    re.IGNORECASE)
_RE_NAVIGATE = re.compile(
    r"\b(?:navigate\s+to|go\s+to|visit)\s+(?P<url>[^\s,]+)", re.IGNORECASE)
_RE_SCROLL = re.compile(r"\bscroll\s+(?P<dir>down|up|to\s+(?:the\s+)?(?:top|bottom))",
                         re.IGNORECASE)
_RE_BACK_FWD = re.compile(r"\bgo\s+(?P<dir>back|forward)\b", re.IGNORECASE)
_RE_NEW_TAB = re.compile(r"\bopen\s+a?\s*new\s+tab\b", re.IGNORECASE)
_RE_DOWNLOAD = re.compile(
    r"\bdownload\s+(?P<target>this\s+file|the\s+file|this|it|"
    r"(?:the\s+)?[^\s,]+(?:\.[a-z0-9]{1,5})?)", re.IGNORECASE)
_RE_READ_BACK = re.compile(
    r"\b(?:display|show|tell\s+me|read|report)\s+(?:me\s+)?(?:the\s+)?"
    r"(?:search\s+)?(?:result|results|outcome|what\s+(?:the\s+)?(?:page|it)\s+(?:says|shows|displays))",
    re.IGNORECASE)
_RE_PAGE_SAY = re.compile(
    r"\bwhat\s+(?:does|is)\s+(?:this|the)\s+page\s+(?:say|show)|"
    r"\bread\s+this\s+page\b", re.IGNORECASE)

# out-of-scope v1 surfaces (clarified: bookmarks/settings are v2) — a prompt
# asking for these asks back with the honest v1 list instead of half-running
_RE_OUT_OF_SCOPE = re.compile(
    r"\b(bookmark|favourite|favorite|incognito|private\s+window|extension|"
    r"add-?on|browser\s+settings|clear\s+(?:history|cache)|password\s+manager)\b",
    re.IGNORECASE)

_NO_BROWSER = ("Blocked: no browser named in the task and no already-open "
               "page to act on — ask the user which browser to use "
               f"({_V1_SURFACE})")


@dataclass
class BrowserStep:
    """One visible browser action — the unit of verification and reporting
    (data-model.md BrowserStep: target is user-named only; value never
    carries secrets)."""
    action: str                 # open|type|click|navigate|scroll|new_tab|download|read_back
    target: str | None = None
    value: str | None = None


@dataclass
class BrowserVerdict:
    decision: str               # "ok" | "blocked"
    reason: str | None          # set when blocked — names the violated rule
    operation: str              # browser-task | ask-back | unsupported
    browser: str | None = None
    steps: list[BrowserStep] = field(default_factory=list)
    sanitized_task: str | None = None


def _blocked(reason: str) -> BrowserVerdict:
    return BrowserVerdict("blocked", reason, OP_UNSUPPORTED)


def _ask_back(reason: str) -> BrowserVerdict:
    return BrowserVerdict("blocked", reason, OP_ASK_BACK)


def _find_browser(task: str) -> str | None:
    m = _RE_OPEN.search(task)
    if m:
        name = m.group(2).lower().replace(" browser", "").strip()
        if name == "default":
            return _DEFAULT_BROWSER
        if name in _BROWSERS:
            return "msedge" if name == "edge" else name
    low = task.lower()
    for name in _BROWSERS:
        if re.search(rf"\b{name}\b", low):
            return "msedge" if name == "edge" else name
    return None


def _quoted_values(task: str) -> list[str]:
    return [(a or b) for a, b in _RE_QUOTED.findall(task)]


def gate_browser_task(task: str, home: str = "/home/administrator") -> BrowserVerdict:
    """The browser-gate pipeline (contracts §1, in order).

    1. empty task → ask-back; shell/chained phrasing → refused (the launch
       lane's scope discipline carries over — the browser is driven by
       visible actions, never command lines).
    2. secret-field phrasing → refused before any step exists (FR-006).
    3. decompose the user-named steps; the browser to act in comes from the
       named browser or the already-open page; neither → ask-back.
    4. an empty step list or unrecognized surface → honest ask-back with
       the v1 list — never a guess.
    """
    task = (task or "").strip()
    if not task:
        return _ask_back(_NO_BROWSER)
    if _RE_SHELL.search(task):
        return _blocked(
            "Blocked: shell/PowerShell/command-line requests are refused — "
            "the browser lane drives the visible browser with typed, "
            "clicked, and navigated actions only")
    if _RE_CHAINING.search(task):
        return _blocked(
            "Blocked: chained commands are refused — one browser request "
            "per turn")
    if _RE_OUT_OF_SCOPE.search(task):
        return _ask_back(
            "Blocked: that browser action is outside the v1 surface "
            f"({_V1_SURFACE}); bookmarks, extensions, and browser settings "
            "are not managed yet — ask the user for a supported action")
    if _RE_SECRET.search(task):
        return _blocked(
            "Blocked: secret-field-refused — credential, password, PIN, "
            "and payment fields are never typed by the browser lane "
            "(FR-006)")

    browser = _find_browser(task)
    # bug wrong-sequence-action: steps are collected with their textual
    # position and emitted in THE TASK'S ORDER — "go to X then type" is
    # navigate-then-type, never the gate's construction order.
    found: list[tuple[int, BrowserStep]] = []
    values = _quoted_values(task)

    if browser:
        found.append((0, BrowserStep("open", target=browser)))

    m = _RE_TYPE.search(task)
    if m:
        found.append((m.start(),
                      BrowserStep("type", target="search bar",
                                  value=m.group("q").strip())))
    elif _RE_SEARCH.search(task):
        # missing-search-verb: bare "search X" = type the query into the
        # engine's search bar (the fleet-standard reading of the verb)
        sm = _RE_SEARCH.search(task)
        found.append((sm.start(),
                      BrowserStep("type", target="search bar",
                                  value=sm.group("q").strip())))
    elif values and re.search(r"\btype\b", task, re.IGNORECASE):
        first_type = re.search(r"\btype\b", task, re.IGNORECASE)
        found.append((first_type.start() if first_type else len(task),
                      BrowserStep("type", target="search bar",
                                 value=values[0])))

    for mm in _RE_CLICK.finditer(task):
        found.append((mm.start(),
                      BrowserStep("click", target=mm.group("target").strip())))
    for mm in _RE_NAVIGATE.finditer(task):
        found.append((mm.start(),
                      BrowserStep("navigate", value=mm.group("url").strip())))
    for mm in _RE_SCROLL.finditer(task):
        found.append((mm.start(),
                      BrowserStep("scroll", target=mm.group("dir").lower())))
    for mm in _RE_BACK_FWD.finditer(task):
        found.append((mm.start(),
                      BrowserStep("navigate",
                                  value=mm.group("dir").lower())))
    if _RE_NEW_TAB.search(task):
        mm = _RE_NEW_TAB.search(task)
        nav = next((s for _p, s in found if s.action == "navigate"), None)
        found.append((mm.start(),
                      BrowserStep("new_tab", target=None,
                                  value=nav.value if nav else None)))
    for mm in _RE_DOWNLOAD.finditer(task):
        found.append((mm.start(),
                      BrowserStep("download", target=mm.group("target").strip())))
    if _RE_READ_BACK.search(task) or _RE_PAGE_SAY.search(task) or (
            not found and not browser):
        mm = _RE_READ_BACK.search(task) or _RE_PAGE_SAY.search(task)
        found.append((mm.start() if mm else len(task),
                      BrowserStep("read_back")))

    found.sort(key=lambda item: item[0])
    steps = [s for _pos, s in found]
    # owner request 2026-12-10, deterministic (the instruction-level FINAL
    # STEP clause was skipped by the agent on 2026-12-10 02:24): every
    # browser-opening turn gets maximize as the LAST numbered step, so the
    # window is always brought to full screen after the work — not left to
    # LLM compliance.
    if any(s.action == "open" for s in steps) and not any(
            s.action == "maximize" for s in steps):
        steps.append(BrowserStep("maximize"))

    if not steps:
        return _ask_back(
            f"Blocked: no recognized browser action in the task — the v1 "
            f"surface is {_V1_SURFACE}; ask the user what they want done")
    # the sanitized directive is the ONLY text sent downstream (the launch
    # lane's discipline): a numbered, user-named step list
    lines = [(f"Browser control on the user's machine, in "
              f"'{browser or 'the already-open browser'}':")]
    for i, s in enumerate(steps, 1):
        detail = f" target='{s.target}'" if s.target else ""
        detail += f" value='{s.value}'" if s.value else ""
        lines.append(f"{i}) {s.action}{detail}")
    return BrowserVerdict("ok", None, OP_BROWSER_TASK, browser, steps,
                          "\n".join(lines))
