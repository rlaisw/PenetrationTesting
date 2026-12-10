# Bug Fix: Named-site prompts run in the right order; DEFAULT search engine is now Google

- **Slug**: wrong-sequence-action
- **Fixed**: 2026-12-09
- **Assessment**: ./assessment.md
- **Status**: applied (live)

## Summary

Three layers fixed: the gate now emits steps **in the task's textual order** ("go to X then type" = navigate-then-type — the deterministic defect), the instructions carry an **ORDER LAW** (the type step lands on the page the preceding navigate opened) plus a **named-site-wins** engine rule, and — per the owner's explicit directive (2026-12-09) — the **DEFAULT search engine is now www.google.com** (replacing Bing) in both the desktop lane and the server-side browser lanes, with the honest captcha-wall note and block-page reporting kept.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `src/agentic_rag_mcp/hermes_browser_gate.py` | modified | steps collected with their textual positions and **sorted by position** — construction order no longer decides ("go to X then type" → `[open, navigate, type, read_back]`; verified live) |
| `src/agentic_rag_mcp/hermes_client.py` | modified | ORDER LAW (never type first and navigate after); named site always wins; **DEFAULT engine → google.com** (owner directive), honest captcha note + block-page reporting retained |
| `dify/AGIAssistant/AGI_Assistant.yml` | modified | the server-side browser lanes' URL derivation → google.com (3 spots), with "if Google captcha-walls, report honestly and offer Bing" |
| `tests/unit/test_hermes_browser_gate.py` | added 3 tests | named-site-before-typing order; no-navigate order unchanged; multi-action textual order |
| `tests/unit/test_server_browser_lane.py` | updated pin | ORDER LAW + named-site-wins + the Google default + the captcha honesty |

## Diff Highlights

```python
# the gate — position-tagged steps, sorted by textual position
found: list[tuple[int, BrowserStep]] = []
... collect each match with mm.start() ...
found.sort(key=lambda item: item[0])
steps = [s for _pos, s in found]
```

```text
ORDER LAW: execute the steps in the task's GIVEN ORDER — the type step
always lands on the page the preceding navigate step opened; NEVER type
first and navigate after. … the user's named site always wins …
when the task names NO site, the DEFAULT search engine is
https://www.google.com (owner directive 2026-12-09) — the same honest
captcha note and block-page reporting apply.
```

## Tests Added or Updated

- `test_named_site_comes_before_typing_in_step_order` — "go to X then type" emits navigate-then-type with the right values
- `test_no_navigate_prompt_keeps_its_order` — `[open, type, read_back]` unchanged
- `test_multiple_actions_keep_textual_order` — click < scroll < read_back
- The instruction pin — ORDER LAW, named-site-wins, Google default, captcha honesty

## Local Verification

- pytest gate + lane + routing suites → **27 passed**
- **Live in the running sidecar** (hot-patched + verified): the gate order `[open, navigate, type, read_back]`, the ORDER LAW text, the Google-default text
- **Both apps published** with the Google URL derivation (DB-verified, count = 2)
- `yaml.safe_load` on the amended yml → parses clean

## Deviations from Assessment

One owner-directed addition beyond the assessment's scope: the DEFAULT engine change (Bing → Google) applies to the same instruction clause and the server-side lanes — applied on the explicit directive in the same edit window, with the assessment's captcha-honesty caveat retained (Google served a 429 wall twice on this network today; the instructions now report that page honestly and offer Bing as the alternative).

## Follow-ups

- Retest from a301-11120: "open chrome, go to www.google.com then type 'hong kong temperature today' at the search bar, display the result" — expect [open → navigate google → type there → read back the Google results], one audit row, one search run.
- Watch for Google 429 walls: they are real on this network's shared IP; the honest block-page report + Bing offer is the designed fallback. If the walls are frequent, an owner decision can flip the default back.
- The next `deploy redeploy` bakes the gate + instructions into the image (the running container is current).
