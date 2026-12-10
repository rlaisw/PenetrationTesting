# Bug Assessment: Preview/Edit page's download URL still loopback — running sidecar container predates the root-relative fix

- **Slug**: user-cannot-access-powerpoint-url-in-preview-edit-mode
- **Created**: 2026-12-07
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: high

## Report (verbatim or summarized)

> user cannot access powerpoint url in Preview/Edit Mode

## Symptom

In Preview/Edit mode (the 👁 completion page at `https://agia.tvb.com.hk/decks/<pid>/<stem>/`), the page's **⬇ Download .pptx** button points at `http://localhost:28080/exports/<pid>/<stem>.pptx` — a loopback URL that resolves to the *clicking* machine for every remote user, so the deck is unreachable from the preview page. Expected: the button downloads the deck. (The chat-answer action bar is NOT affected — its links were rebuilt same-origin in the sibling bug and verified 200 through the edge.)

## Reproduction

1. Open the Preview/Edit page through the public edge: `curl -skL --resolve agia.tvb.com.hk:443:127.0.0.1 https://agia.tvb.com.hk/decks/deploy_automation_20261119/deploy_automation_20261119_034050/` → **200 text/html, 2,251 bytes, 1 redirect** (the benign Next 308).
2. The page contains exactly one URL: `<a class="btn download" href="http://localhost:28080/exports/deploy_automation_20261119/deploy_automation_20261119_034050.pptx" download>&#11015; Download .pptx` (loopback count = 1).
3. From any non-host browser that href is dead (localhost → the user's own machine).
4. Contrast repo state: `src/agentic_rag_mcp/ppt/completion.py:110` — `download_url = f"/exports/{project_id}/{stem}.pptx"` (root-relative, R1 fix, landed 2026-12-07).
5. Contrast container state: `docker inspect agentic-rag` image created **2026-12-02T09:34:23Z** — five days before the R1 fix.

[NEEDS CLARIFICATION: the reporting user's machine and the exact URL they saw — presumed the page-internal ⬇, the only URL in the page.]

## Suspected Code Paths

- `src/agentic_rag_mcp/ppt/completion.py:106-110` — R1 fix in the repo: the page's Download button is root-relative (`/exports/…`); **not** the running behavior.
- `agentic-rag` container (image `agentic-rag-mcp:latest`, created 2026-12-02) — serves the pre-R1 page: the button still renders from `cfg.ppt_exports_url_base` (`http://localhost:28080/exports`), the loopback default (`config.py:120`).
- `ai-chat-landing/app/decks/[[...path]]/route.ts` — the R2 proxy (serves the page same-origin; passes upstream body bytes through **unmodified**, so the page-internal loopback href reaches the user verbatim).
- `.specify/bugs/user-cannot-access-powerpoint-download-link/test.md` (round 1, "Residual Risks") — this exact deployment lag was documented as the known residual: "the sidecar container predates the R1 completion.py change… lands on `deploy redeploy`."

## Root Cause Hypothesis

**Deployment lag, not a code defect.** The R1 root-relative button fix is in the repository (verified: `completion.py:110`) and locked by unit + contract tests (16 passed), but the running sidecar container was built from the **2026-12-02** tree — five days before the fix — so the live stack still serves the pre-R1 completion page with `http://localhost:28080/exports/…` baked into its only URL. The renderer-side same-origin rebuild (R1) protects the *chat-answer* links (proven 200 through the edge) but deliberately does **not** rewrite proxied page bodies, so the Preview/Edit page's own button stays loopback until the container is rebuilt. This is the residual risk the sibling bug's verification explicitly deferred to `deploy redeploy`. Confidence: **high** — reproduced live through the public edge with the image timestamp as direct evidence.

## Proposed Remediation

**Preferred**: redeploy the sidecar so the R1 fix reaches the page: `python -m agentic_rag_mcp.deploy redeploy` (rebuilds the `agentic-rag-mcp` image from the current tree — `completion.py:110` lands), then `python -m agentic_rag_mcp.deploy verify`. No DSL change is involved (the fix is sidecar code only), so no Dify republish is required for this one — but if the runbook is followed wholesale, publish both "AGI Assistant" apps by explicit ID, never by name.

**Alternatives** (optional hardening, not required to close this):
- Proxy-side rewrite: in `app/decks/[[...path]]/route.ts`, rewrite `http://localhost:28080/` prefixes in the proxied HTML to same-origin paths — so even a *stale* container serves working links. Trade-off: the proxy mutates upstream body bytes (only this page family, and the page is tiny/ours), adding a fragile text-substitution layer for a problem the redeploy eliminates at the source.
- Battery lock: extend the deploy-verify deck scenario (`src/agentic_rag_mcp/deploy/battery.py:227-230`, "link=… serves=…") to also assert the served completion page contains **no** `localhost:28080` href — turning this deployment-lag class into a `verify` failure instead of a user-visible break.

**Files likely to change**:
- none (redeploy) — the code fix is already merged;
- optionally `src/agentic_rag_mcp/deploy/battery.py` (the no-loopback assertion) and, only if the hardening alternative is chosen, `ai-chat-landing/app/decks/[[...path]]/route.ts` + its route test.

**Tests to add or update**:
- deploy battery: fetch a served completion page after redeploy and assert `localhost:28080` does not appear in the body (pins the container to the R1+ code).
- (only for the hardening alternative) a route test: upstream HTML carrying a loopback href is rewritten to `/exports/…` in the response.

## Risks & Considerations

- Redeploy restarts the sidecar container — brief downtime for the MCP lanes; the gateway reconnects its `mcp_servers` on start (boot tax ~4 min with `a301-11120` registered-and-offline, `startup.sh` now waits it out).
- Until the redeploy runs, the **workaround** stands: the chat-answer ⬇ action bar works (verified 200 through the edge) — the deck is reachable, just not from inside the preview page.
- After redeploy the page-internal ⬇ becomes root-relative and rides the already-verified `/exports` proxy chain — no renderer change needed.
- The loopback `ppt_exports_url_base` default (`config.py:120`) still feeds the `ppt_export` **tool result** (D01 frozen, intentional) — the renderer rebuild handles it; do not "fix" the config in the same breath.

## Open Questions

- [NEEDS CLARIFICATION: reporting user/machine + the exact URL they saw — presumed the preview-page ⬇, the page's only URL]
- [NEEDS CLARIFICATION: whether a redeploy is wanted now — it restarts the sidecar; pick a window]