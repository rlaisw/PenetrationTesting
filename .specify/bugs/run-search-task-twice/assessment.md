# Bug Assessment: One compound browser prompt triggers the lane tool twice (double search run)

- **Slug**: run-search-task-twice
- **Created**: 2026-12-09
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: low

## Report (verbatim)

> "i typed open chrome browser, then go to www.google.com , type "hong kong hang seng index today" at search bar , display the result, it runs to search two-times"

## Symptom

One compound browser-control prompt produced **two full `hermes_browser_task` invocations 29 seconds apart** (audit: 08:46:25 executed, 27.5 s; 08:46:54 executed, 25.4 s) — the user watched the search run twice. Expected: one invocation handling all steps, one search run.

## Reproduction

1. From a301-11120, send a compound browser prompt ("open chrome browser, then go to www.google.com, type X at search bar, display the result").
2. The Dify agent calls `hermes_browser_task`; the lane's internal agent turn narrates a plan and completes step 1 (browser launched, Bing loaded) — its recorded outcome is **plan-narration, not a final step report** ("I'll load the schemas… Step 1: launching… landing on Bing so there's a search bar for step 2. / Step" — truncated narration; the audit row is still marked executed).
3. The Dify agent, seeing an incomplete/plan-style result for the first call, **calls the tool again** — the second invocation re-runs the whole flow (open + type + submit): "STEP 1: open chrome — ok… STEP 2: type … ok: text typed and submitted" — the search executes twice.

## Suspected Code Paths

- `src/agentic_rag_mcp/hermes_client.py` — `BROWSER_CONTROL_INSTRUCTIONS`: the completion mandate ("Execute ONLY the numbered steps… report each step… end with BROWSER:") does not explicitly forbid the internal agent from **narrating a plan and ending the turn after step 1**; nothing pins "all steps in this single turn".
- `dify/AGIAssistant/AGI_Assistant.yml` — the spec-058 routing clause ("call hermes_browser_task with the FULL request text unchanged") has **no single-call rule**: nothing tells the Dify agent that one request = ONE lane call, and that a plan-style/partial result must be relayed to the user rather than re-invoked (contrast the transport-error rule, which does pin "one tool attempt per turn").

## Root Cause Hypothesis

A two-layer behavioral gap, both LLM-instruction level (no deterministic code defect): (a) the lane's internal agent ended its first turn with plan narration after completing only the launch step, instead of executing every numbered step and reporting them in one turn; (b) the Dify agent treated the first call's result as incomplete and invoked the whole lane a second time, re-running every step. Both layers lack an explicit "one request = one lane call = all steps in that call" rule. The double run is visible (two searches), honest (both runs executed and reported), and wasteful — but not a routing/consent/security defect. Confidence: **high** (both audit rows and their outcome texts captured the exact sequence).

## Proposed Remediation

**Preferred** — two instruction one-liners, mirroring the proven transport no-retry rule:

1. `BROWSER_CONTROL_INSTRUCTIONS` (`hermes_client.py`): add "Execute EVERY numbered step in this ONE turn — never end the turn after a planning narration or a partial step list; a turn that completes fewer than all steps must end with BROWSER: PARTIAL naming the completed and remaining steps, not a plan."
2. The DSL routing clause (`AGI_Assistant.yml`, the spec-058 sentence): append "ONE hermes_browser_task call per browser-control request — if the result is partial or plan-like, relay it verbatim to the user and let them re-ask; NEVER call the tool a second time in the same turn" (the transport-error rule's pattern applied to this class).

**Alternatives**:

- Deterministic: the lane tool could return a machine-checkable `steps_remaining` field that the DSL-side honesty check asserts — heavier than needed for an instruction-level pattern.
- Suppression: dedupe audit rows within N seconds — wrong fix; the audit is honest, the execution is the duplicate.

**Files likely to change**:

- `src/agentic_rag_mcp/hermes_client.py`
- `dify/AGIAssistant/AGI_Assistant.yml`
- `tests/unit/test_server_browser_lane.py` (the instruction pin)
- `tests/contract/test_dsl_compound_browser_routing.py` (the routing pin)

**Tests to add or update**:

- The instruction pin asserts the "every step in one turn / never end on a plan" clause.
- The routing contract pin asserts the "ONE call per request / never re-invoke" clause.

## Risks & Considerations

- Instruction-only fixes are pattern-level, not mechanical — the pins keep the text present but cannot fully determine LLM behavior; a residual re-run risk remains (accept and observe).
- The publish requires the console credential (available) and both explicit app IDs.
- Also noted while tracing (not this bug): the user's prompt named **google.com** and the lane loaded **Bing** (the Bing-first instruction overrides the user's named site — a separate, debatable behavior worth its own report if you want the named site honored; this assessment's remediation does not change it).

## Open Questions

- [NEEDS CLARIFICATION: whether the Dify agent's second call was prompted by the first call's plan-style output (the captured evidence) or by an internal retry mechanism not visible in the audit — the outcome texts strongly support the former.]
- [NEEDS CLARIFICATION: should the lane honor a user-named search engine (google.com) with an honest captcha-risk disclosure instead of always forcing Bing? A separate small report if you want that behavior change.]
