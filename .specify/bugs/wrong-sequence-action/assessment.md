# Bug Assessment: Named-site prompt executed in the wrong order — typed on Bing, navigated to Google after, read back a homepage

- **Slug**: wrong-sequence-action
- **Created**: 2026-12-09
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: high

## Report (verbatim, condensed)

> "i typed open chrome, go to www.google.com then type 'hong kong temperature today' at the search bar, display the result, but chatbot do sequence are wrong"
>
> The agent's report: STEP 1 open → loaded **bing.com**; STEP 2 typed the search **on Bing** and submitted; STEP 3 **then navigated to google.com** (homepage, no captcha); STEP 4 read back the **Google homepage doodle** — and honestly noted: "the final page was the Google homepage, not a results page… I can't report a temperature reading from this run."

## Symptom

A prompt that names a site then asks to type there produced a useless sequence: the search ran on Bing (against the user's named site), the named site was navigated to *after* the typing (landing on its homepage), and the read-back returned homepage content — no result, verdict SUCCESS. Expected: navigate to google.com first, type the query there, read back the Google results.

## Reproduction

1. Gate decomposition (deterministic, just re-run): `gate_browser_task("open chrome, go to www.google.com then type 'hong kong temperature today' at the search bar, display the result")` → steps emitted as **`[open, type, navigate(google.com), read_back]`** — the TYPE step lands BEFORE the NAVIGATE step even though the user said "go to google.com **then** type". The gate appends steps in a fixed construction order (open → type → click → navigate …), not the task's textual order.
2. The instructions' engine rule (added for the captcha bug) is **unconditional**: "navigate to https://www.bing.com FIRST … and type in Bing's search bar" — it overrides the user's named site.
3. The lane agent followed both literally: typed on Bing (honoring the engine rule and the gate's type-first list), then navigated to Google (the orphaned navigate step), then read back the homepage (audit 08:56:08, executed, 23 s — one call, so the double-run fix held).

## Suspected Code Paths

- `src/agentic_rag_mcp/hermes_browser_gate.py` — `gate_browser_task`: steps are appended in fixed code order; `_RE_TYPE` runs before `_RE_NAVIGATE.finditer()`, so "go to X then type" always emits type-then-navigate. The **deterministic** defect.
- `src/agentic_rag_mcp/hermes_client.py` — `BROWSER_CONTROL_INSTRUCTIONS`: the "SEARCH ENGINE: navigate to bing.com FIRST" clause is unconditional (added 2026-12-09 for the captcha bug) and conflicts with a user-named site; no ORDER law says steps run in task order with typing landing on the navigated page.

## Root Cause Hypothesis

Three compounding causes, one deterministic and two instruction-level: (a) **the gate emits steps in construction order, not textual order** — "go to X then type" becomes type-then-navigate, so even a perfectly obedient agent would type on the wrong page; (b) the unconditional Bing-first engine rule overrides the user's named site (my own earlier fix, over-broad — the prior assessment's open question called exactly this); (c) the instructions lack an order law tying the type step to the page the preceding navigate landed on. The honest reporting chain worked (the agent disclosed the useless sequence instead of fabricating a temperature), and the one-call rule from the previous bug held (a single audit row). Confidence: **high** — the gate misordering reproduces deterministically and the audit row matches the pasted report exactly.

## Proposed Remediation

**Preferred** — three small fixes:

1. **Gate order fix** (`hermes_browser_gate.py`): collect each step match with its `start()` position in the task text and emit the steps list **sorted by textual position** — "go to X then type" yields `[open, navigate(X), type, read_back]`. Deterministic; unit-testable.
2. **Conditional engine rule** (`hermes_client.py`): "If the task names a site or engine, navigate THERE and type on THAT page — the user's named site always wins (if it is Google, add one honest note that Google may captcha-wall this network's shared IP; if the block page appears, report that). Bing-first applies ONLY when the task names no site." Replaces the unconditional clause.
3. **ORDER law** (`hermes_client.py`): "Execute the steps in the task's given order; the type step always lands on the page the preceding navigate opened — never type first and navigate after."

**Alternatives**: fixing only the gate (deterministic) and leaving the instructions — leaves cause (b) able to override named sites again; not recommended alone.

**Files likely to change**:
- `src/agentic_rag_mcp/hermes_browser_gate.py`
- `src/agentic_rag_mcp/hermes_client.py`
- `tests/unit/test_hermes_browser_gate.py`, `tests/unit/test_server_browser_lane.py`

**Tests to add or update**:

- Gate: "go to X then type" → steps ordered `[open, navigate, type, read_back]`; "open and type" (no navigate) unchanged; multiple navigates keep textual order.
- Instructions pin: the named-site-wins clause + the order law + the Bing-only-when-unnamed clause.

## Risks & Considerations

- The engine-rule reversal must keep the captcha protection: unnamed-site prompts still Bing-first; named-Google prompts carry the honest risk note (the 429 behavior is real on this network).
- Hot-patch the sidecar after the edit; the next redeploy bakes it (the standing pattern).
- The gate order fix touches the step list consumed by the sanitized task text — re-run the full gate matrix.

## Open Questions

- [NEEDS CLARIFICATION: none blocking — the user's intent (the named site is where the typing happens) is unambiguous from the report.]
