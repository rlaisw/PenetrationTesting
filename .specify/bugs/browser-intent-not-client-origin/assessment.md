# Bug Assessment: Browser intents run server-side (visible Chromium on the host) — by design, not a routing failure

- **Slug**: browser-intent-not-client-origin
- **Created**: 2026-12-09
- **Source**: pasted text
- **Verdict**: invalid — not a bug (expected behavior per spec 037)
- **Severity**: low

## Report (verbatim)

> "browser intent from a301-11120 opens the visible Chromium on the server host (a301-vm93) via the server-side Playwright lane instead of on the requesting machine — spec 037 design; browser-navigate-v2 has no client_origin parameter"

Underlying user report: typed "open chrome browser, type 'What is the temperature in Hong Kong today?' at search-bar, then display the result" at a301-11120; Chrome launched on the server host instead.

## Symptom

A browser-intent prompt from fleet client a301-11120 opens the visible Chromium on the **server host's desktop** (a301-vm93 / Windows host), not on the requesting machine. Expected by the user: the browser opens on their machine. What actually happens (all steps verified working): the prompt routes to the server-side dynamic Playwright lane, the search URL is derived (`https://www.bing.com/search?q=…`), the page is navigated and read, and **the temperature result is displayed in the chat answer** — a visible Chrome window pops on the host desktop as a side effect.

## Reproduction

1. From a registered fleet client (e.g. a301-11120), send: "open chrome browser, type '<query>' at search-bar, then display the result".
2. The intent classifies to the browser lane (spec 037); the sidecar's `browser_navigate_v2` derives the final URL and navigates the dynamic-lane browser; `browser_read_v2` reads the page. Audit (2026-12-09T01:24:26–28Z): `browser-navigate-v2` → `await page.goto('https://www.bing.com/search?q=What+is+t…')`, `browser-read-v2` → executed, both `target=None` (the lane has no remote target).
3. The answer displays the result in chat; a visible Chromium window opens on the server host's desktop. No browser opens on the requesting machine — by design.

## Suspected Code Paths

- `src/agentic_rag_mcp/server.py:2044` — `browser_navigate_v2(url, conversation_id, ctx)`: **no `client_origin` parameter**; docstring: "Navigate the dynamic-lane browser to a URL… The page opens in the visible Chromium." The dynamic lane is the server-side Playwright MCP (`:3002`, Scheduled Task `playwright-mcp-server`).
- Host Scheduled Task `playwright-mcp-server` — `Task To Run: conhost.exe --headless cmd /c …\playwright-mcp.cmd --isolated --port 3002 --host 127.0.0.1` — the `--headless` flag belongs to **conhost** (hides the console window); the Playwright MCP server itself runs **without** `--headless`, whose default is a headed (visible) Chromium. This is why a window pops on the host desktop.
- Contrast (routing is NOT broken): the desktop/office lanes all carry `client_origin` (spec 053) — the same day, a printer action from a301-11120 correctly carried `target=a301-11120` end-to-end.

## Root Cause Hypothesis

Not a defect — a deliberate design decision (spec 037): browser intents route to the server-side browser lanes (browser_scripted_run + the dynamic Playwright MCP lane) and **never** via OS/desktop automation on client machines, because browsed page content is untrusted context ("no fleet action originates from a page; adversarial A2 is an acceptance gate"). The browser-v2 tools therefore have no client_origin parameter and cannot target the requesting machine. The visible Chromium on the host is the Playwright MCP server's default headed mode (no `--headless` server flag in the task), while the console was deliberately hidden via conhost. Confidence: **high** — audit rows, the tool signature, the task's launch arguments, and the documented spec posture all agree.

## Proposed Remediation

**Verdict is "not a bug", so there is nothing to fix as a defect.** The observed friction is real, though; the owner should pick one design posture:

**Preferred (minimal, no security change)**: make the dynamic lane's browser invisible on the host by adding `--headless` to the `playwright-mcp.cmd` arguments in the `playwright-mcp-server` Scheduled Task (next to `--isolated`), then restart the task. Remote users' browser intents stop popping windows on the host desktop; the chat answer keeps displaying the results. This is a host-side task-argument change (plus DEPLOY.md note), not a source change.

**Alternatives**:
- Keep headed-by-design (operator observability of what the lane browses) and instead set user expectations in the answer wording (DSL-side: the browser answer states the browsing runs on the server and the result is displayed here). Trade-off: no visible change on the host, but user confusion persists.
- Add `client_origin` to the browser lanes and run browsing on the requesting machine — **not recommended**: it contradicts spec 037's untrusted-content rule (browsers on fleet desktops expand the attack surface and would let browsed pages originate fleet actions). Would require a spec revision and security review.

**Files likely to change** (only for the preferred variant):
- Host Scheduled Task `playwright-mcp-server` action arguments (host-side, outside the repo)
- `DEPLOY.md` (document the `--headless` flag in the task definition)

**Tests to add or update**: none for the preferred variant (host config); if the answer-wording alternative is chosen, the DSL honesty-check/acceptance scripts that pin browser-lane answers.

## Risks & Considerations

- Making the lane headless removes the operator's incidental ability to watch what the lane browses on the host screen — if that visibility was intentional, keep headed.
- Any change that moves browsing onto client machines would be a security-posture reversal (spec 037) — out of scope for a bug fix.
- The result-display half of the user's request worked correctly (browser-read-v2 executed; the temperature result reached the chat) — the report is only about where the browser window appears.

## Open Questions

- [NEEDS CLARIFICATION: was the headed (visible) Chromium an intentional observability choice, or incidental (Playwright MCP default)? The conhost `--headless` suggests the console was deliberately hidden while the browser was left at its default.]
- [NEEDS CLARIFICATION: do fleet users expect browser intents to open browsers on their machines generally, or only when they phrase it as "open chrome"? The lane answers both phrasings the same server-side way.]
