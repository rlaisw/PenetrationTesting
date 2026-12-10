# Bug Fix: deck links rebuilt same-origin — /exports + /decks proxy routes, root-relative page button

- **Slug**: user-cannot-access-powerpoint-download-link
- **Fixed**: 2026-12-07 (round 2: 2026-12-07)
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

**Round 1:** the Chat UI stopped trusting the origin baked into deck URLs — `parseDeckLink` rebuilds every deck link same-origin as root-relative paths, served by two new Next.js proxy routes (`/exports/[project]/[file]`, `/decks/[[...path]]`) forwarding to the sidecar on `127.0.0.1:28080`; the sidecar's completion-page Download button went root-relative.
**Round 2 (from `test.md`'s live finding):** the `/decks` route normalized away the trailing slash before proxying, so Next 16's 308 slash-strip left the route echoing the sidecar's 307 back — an infinite redirect loop on the live stack. The route now normalizes the page shape to the sidecar's **slashed canonical URL** before proxying, answering 200 directly.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `ai-chat-landing/lib/deck-url.ts` | modified (R1) | `parseDeckLink` drops the href origin; returns `/exports/…` + `/decks/…` root-relative paths (spec-052 pattern) |
| `ai-chat-landing/app/exports/[project]/[file]/route.ts` | added (R1) | `.pptx` download proxy → `127.0.0.1:28080`, validated shape only, `no-store`, redirect Location rewritten same-origin, honest 404/502 |
| `ai-chat-landing/app/decks/[[...path]]/route.ts` | added (R1) + **fixed (R2)** | completion-page + relative `slides/<file>` proxy, same guarantees; **R2:** page paths normalized to the slashed canonical upstream (`upstreamPath`) before fetch — slide assets pass through unchanged |
| `ai-chat-landing/app/exports/[project]/[file]/route.test.ts` | added (R1) | 5 tests: shape 404s, byte/no-store passthrough, upstream-404, redirect rewrite, 502 |
| `ai-chat-landing/app/decks/[[...path]]/route.test.ts` | added (R1) + **extended (R2)** | 7 tests: same matrix + slide asset + **unslashed request → slashed upstream fetch → 200, no 307 loop** |
| `ai-chat-landing/lib/deck-url.test.ts` | modified (R1) | re-pinned to same-origin output (the old tests pinned the defect), relative-input null cases kept |
| `src/agentic_rag_mcp/ppt/completion.py:106` | modified (R1) | page Download button → root-relative `/exports/<pid>/<stem>.pptx` (with comment) |
| `tests/unit/test_ppt_completion.py:114,129` | modified (R1) | pin root-relative button + absolute absence |
| `tests/contract/test_ppt_completion_contract.py` | modified (R1) | `decks_page` assertions pin root-relative button; tool result (`bridge.py:367`) stays absolute/D01-frozen |

## Diff Highlights

```ts
// R2 — app/decks/[[...path]]/route.ts: break the 308/307 loop
// Next 16 308-strips a trailing slash before this handler runs, but the
// sidecar's canonical page route (/decks/<pid>/<stem>/) requires it —
// proxying the unslashed form would 307 back and loop with Next's 308.
const upstreamPath =
  /\/slides\/[^/]+$/.test(path) || path.endsWith("/") ? path : path + "/"
const res = await fetch(`${UPSTREAM}${upstreamPath}`, { redirect: "manual" })
```

```ts
// R1 — lib/deck-url.ts: origin is never trusted (was: `${url.origin}${path}`)
downloadUrl: `/exports/${exports[1]}/${exports[2]}.pptx`,
pageUrl: `/decks/${exports[1]}/${exports[2]}/`,
```

## Tests Added or Updated

- `app/decks/[[...path]]/route.test.ts::normalizes an unslashed page path to the slashed upstream (no 307 loop)` — **R2 regression pin**: a request the way Next delivers it (slash stripped) must fetch the sidecar's slashed canonical URL and answer 200, never echo a 307.
- `app/exports/[project]/[file]/route.test.ts` — shape validation, byte + `no-store` + content-type passthrough, upstream-404 mapping, Location rewrite, 502.
- `app/decks/[[...path]]/route.test.ts` (R1 set) — completion page + slide asset passthrough, same guarantees.
- `lib/deck-url.test.ts` — loopback-origin hrefs parse to root-relative output; foreign origins dropped; malformed inputs null.
- `tests/unit/test_ppt_completion.py` + `tests/contract/test_ppt_completion_contract.py` — page button root-relative, absolute loopback absent; `ppt_export` tool URL stays absolute (D01 frozen).

## Local Verification

- Round 2: `pnpm vitest run` on the three fix files → **17 passed**; full `pnpm test` → **410 passed / 70 files**; `tsc --noEmit` clean; eslint 0 errors (1 pre-existing warning `scripts/stop-button-check.mjs`).
- **Live chain re-probe (running stack, real deck artifact `deploy_automation_20261119_034050`):**
  - `GET :3000/decks/<pid>/<stem>` (unslashed, how Next delivers it) → **200 `text/html`** directly — loop broken
  - `GET :3000/decks/<pid>/<stem>/` following redirects → **200 `text/html` after 1 redirect** (the benign Next 308)
  - ghost deck → **404**; traversal probe → **404**
  - `GET :3000/exports/<pid>/<stem>.pptx` → **200** with the pptx content-type (round-1 live proof, unchanged)
  - The served page's own ⬇ button still carries `localhost:28080` — the **running container** predates the R1 `completion.py` change; lands on `deploy redeploy` (follow-up), the renderer-side rebuild already protects users regardless.
- Round 1 (unchanged): vitest 409→410 passed across rounds; pytest full battery **1,646 passed**; mypy clean; ruff findings in `completion.py` predate the fix.

## Deviations from Assessment

- Round 2 was driven by `test.md`'s live finding, not the assessment: the `/decks` route as assessed (R1) was loop-broken by Next's 308 + the sidecar's 307. The R2 normalization (and its regression test) is the minimal fix; `skipTrailingSlashRedirect` was considered and rejected — a global next.config behavior change to fix one route.
- The assessment's "alternatives" (config-side public base, tool-side relative URLs) were rejected as planned; no other deviations.

## Follow-ups

- `python -m agentic_rag_mcp.deploy redeploy` so the root-relative completion button reaches the served pages, and publish both "AGI Assistant" apps by explicit ID (`194e1edf-…` Chat UI lane / `7863fbe2-…` twin); then `deploy verify` + a final live click of ⬇ and 👁 from a non-host browser.
- Old conversations keep loopback links in their text; the renderer rebuilds them at render time by design — no migration.
- The `[ppt] exports_url_base` config default remains loopback and still feeds the `ppt_export` tool result (D01 frozen) — intentionally unchanged.