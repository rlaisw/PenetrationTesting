# Bug Assessment: Compound "open chrome + search + show result" prompt drops the launch step — browser routing rule doesn't decompose multi-part requests

- **Slug**: cannot-do-multi-steps-request
- **Created**: 2026-12-09
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: medium

## Report (verbatim)

> "cannot do multi-steps : unable to lunch chrome browser and display search result in one process"

User's test prompt: "open chrome browser, type 'What is the temperature in Hong Kong today?' at search-bar, then display the result" — typed at a301-11120 after the provision-token fix (the flow now runs end-to-end server-side).

## Symptom

The compound prompt produces only the second half of the request: the search runs server-side (headless) and the temperature result displays in chat, but **no Chrome window ever opens on the requesting machine** — the "open chrome browser" component is silently dropped. Expected by the user: Chrome opens on their machine *and* the result is shown, in one turn.

## Reproduction

1. From a registered fleet client (e.g. a301-11120, signed in), send: "open chrome browser, type '<query>' at search-bar, then display the result".
2. The routing rule in the deployed agent instructions (`dify/AGIAssistant/AGI_Assistant.yml`, launch-scope section): *"any prompt naming a BROWSER (chrome, edge, firefox, brave, browser) with typing/search/reading intent is a WEB/BROWSER intent — route it to the BROWSER LANES… 'Open chrome and type X in the search bar' means: browse and read — a dynamic-lane task, NOT desktop automation"* — the whole compound prompt routes browser-lane-only; **no `hermes_launch_app` call is made** (browsers are explicitly carved out of the launch+desktop-followup capability, which is supported for NON-BROWSER programs only).
3. Server-side browsing executes (audit, 2026-12-09T03:06Z: `browser-navigate-v2` → wttr.in, `browser-read-v2` → `current_condition` retrieved and displayed in chat). No `launch-app` audit row exists for the attempt; no Chrome on a301-11120.
4. Contrast: "open chrome" **alone** (no typing/search intent) correctly routes to `hermes_launch_app` and opens Chrome on the requesting machine — the gap is only the compound case.

## Suspected Code Paths

- `dify/AGIAssistant/AGI_Assistant.yml` (~line 1573, launch-scope rule "BROWSER programs are DIFFERENT (spec 037)") — the routing text that discards the launch component of compound browser prompts; this is the artifact the deploy publishes to the Dify app.
- `src/agentic_rag_mcp/server.py:1059` (`hermes_launch_app`) — the remote-aware launch lane that *would* open Chrome on the requesting machine (launch-only: no arguments, no typing — a reviewed action).
- The browser lanes (`browser_navigate_v2`/`browser_read_v2`, server.py:2044+) — the part that already works.
- `src/agentic_rag_mcp/deploy/battery.py` (scenario_office_routing pattern) — where a routing regression test for the compound prompt would live.

## Root Cause Hypothesis

The launch-scope routing rule was written (spec 037, and the 2026-11-06 typing-search bug) to stop desktop automation inside browsers — correctly, since browsed content is untrusted. But the rule over-fires on compound requests: any prompt that names a browser *and* mentions typing/search is routed **exclusively** to the server-side browser lanes, so the benign launch component ("open chrome" — a plain executable launch, remote-capable via `hermes_launch_app`, with no automation) is silently discarded instead of being executed alongside the server-side search. The result half works (verified live at 03:06Z); the launch half never runs. Confidence: **high** — the rule text, the agent's own routing reasoning (recovered from the Dify DB), and the audit's browser-lane-only execution all agree.

## Proposed Remediation

**Preferred** — amend the routing rule to decompose compound browser prompts (the hybrid the owner endorsed in the `browser-intent-not-client-origin` assessment, option 1):

1. A prompt that BOTH asks to open a named browser AND includes a search/read intent now takes **both lanes in one turn**: first `hermes_launch_app` with just the launch part ("open chrome" — Chrome opens on the requesting machine; the lane is remote-aware and gated), then the server-side browser lanes for the search/read part exactly as today (`browser_navigate_v2` + `browser_read_v2`, headless).
2. The answer reports both honestly: "Chrome is now open on your machine. I performed the search on the server (browsers are never automated on your machine by design) — the temperature is X."
3. Keep the security line untouched: no typing/clicking/automation in the user's browser window; the search itself stays server-side (untrusted-content law unchanged).

**Alternatives**:
- Answer-wording only (tell the user the browsing ran server-side, no local Chrome) — already rejected: the user explicitly wants the visible browser.
- Client-side browsing automation (typing into the local Chrome) — rejected: reverses the spec-037 posture; requires a spec revision and security review; adds consent prompts.

**Files likely to change**:
- `dify/AGIAssistant/AGI_Assistant.yml` — the launch-scope routing rule text (the compound-decomposition clause)
- Possibly `specs/037-browser-lanes/spec.md` (a one-paragraph amendment documenting the hybrid routing)
- `src/agentic_rag_mcp/deploy/battery.py` — a routing scenario pinning the compound behavior

**Tests to add or update**:
- Battery routing scenario: the compound prompt ("open chrome and search for X") must produce BOTH a `launch-app` audit row (target = the requesting machine) AND `browser-navigate-v2`/`browser-read-v2` rows — mirroring `scenario_office_routing`'s shape.
- If a CDP acceptance script is preferred (the `ai-chat-landing/scripts/*.mjs` family), an `open-chrome-search-check.mjs` asserting the answer mentions the opened browser.

## Risks & Considerations

- **Shipping dependency**: this is a Dify chatflow prompt change — the publish step needs the Dify console password (the standing 401 blocker; `docker exec -it docker-api-1 flask reset-password` then update `config.toml`). Until then the yml edit cannot reach production.
- **Turn latency grows**: the compound turn now includes a remote launch (60–74 s observed) plus the server-side search — comfortably inside the ~300 s tool window but noticeably slower; the answer should set expectations.
- The launch part requires the target desktop unlocked (`CONTROL_UNAVAILABLE` otherwise) — the honest refusal already covers it.
- The machine-identity gate (spec 053) applies to the launch — a wrong-machine origin refuses safely.
- Scope creep risk: the rule edit must not loosen the "no automation in browsers" line — the amendment is launch-only.

## Open Questions

- [NEEDS CLARIFICATION: should the launch and the server-side search run concurrently (faster answer) or launch-first (the user sees Chrome open before the result arrives)? The draft assumes launch-first for the honest narrative.]
- [NEEDS CLARIFICATION: whether to also cover "open Edge/Firefox + search" in the same rule edit (the rule text names chrome, edge, firefox, brave — the amendment should cover all named browsers uniformly).]
