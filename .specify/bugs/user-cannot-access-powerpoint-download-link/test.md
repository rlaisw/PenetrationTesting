# Bug Verification: deck links same-origin end-to-end — download + preview proven through the public edge

- **Slug**: user-cannot-access-powerpoint-download-link
- **Tested**: 2026-12-07 (round 2)
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The round-1 fix held and the round-2 loop repair held: every deterministic layer passes (17 fix tests, 410 vitest, 16 ppt battery, tsc/eslint/mypy), and the original symptom no longer reproduces **through the real nginx TLS edge** — a real deck artifact downloads `200` as `…presentationml.presentation` via `https://agia.tvb.com.hk/exports/<pid>/<stem>.pptx`, and the preview page serves `200 text/html` with **no redirect loop** (unslashed: 200 direct; slashed: one benign Next 308 then 200). Ghost decks end 404. The R1–R2 split verdict from the previous round is closed.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix, live — **download**) | `curl https://agia.tvb.com.hk/exports/<pid>/<stem>.pptx` via nginx SNI → edge → web:3000 → proxy → sidecar (real artifact `deploy_automation_20261119_034050.pptx`) | pass | **200**, pptx content-type through the full public chain — the reported symptom (unreachable download link) is gone |
| Reproduction (post-fix, live — **preview page**, the R2 loop) | `curl https://agia.tvb.com.hk/decks/<pid>/<stem>` (unslashed, the form Next delivers) and the slashed form | pass | **200 `text/html`** direct (unslashed); slashed → one benign Next 308 → **200** — the 308×307 infinite loop from the previous round is broken |
| Reproduction (live — negative shapes) | ghost deck via edge, traversal probe | pass | ghost → 308 → **404** after 1 redirect; `slides/..%2F..%2Fetc.svg` → 404 — no listing, no traversal, same-origin Location rewrites only |
| New / updated tests | `pnpm vitest run lib/deck-url.test.ts "app/exports/[project]/[file]/route.test.ts" "app/decks/[[...path]]/route.test.ts"` | pass | **17 passed** — incl. the R2 regression pin "normalizes an unslashed page path to the slashed upstream (no 307 loop)" |
| Regression suite | `pnpm -C ai-chat-landing test` → **410 passed / 70 files**; `.venv/bin/python -m pytest tests/unit/test_ppt_completion.py tests/contract/test_ppt_completion_contract.py -q` → **16 passed** | pass | full pytest battery 1,646 passed at fix time (same Python tree — R2 touched no Python); no regressions |
| Lint / type-check | `tsc --noEmit` clean; eslint 0 errors (1 pre-existing warning `scripts/stop-button-check.mjs`); mypy clean on `completion.py` | pass | pre-existing states unchanged |

## Output Excerpts

```
vitest (fix files):   Test Files 3 passed (3) · Tests 17 passed (16 + R2 pin)
vitest (full):        Test Files 70 passed (70) · Tests 410 passed (410)
pytest (ppt battery): 16 passed, 7 warnings in 41.21s

LIVE — through the real nginx :443 edge (SNI agia.tvb.com.hk, real artifact):
/exports/<pid>/<stem>.pptx  → 200 (application/vnd…presentationml.presentation)
/decks/<pid>/<stem>         → 200 (text/html; charset=utf-8)          ← no loop (R2)
/decks/<pid>/<stem>/        → 308 → 200 (text/html)                    ← benign single redirect
/decks/ghost/none/          → 308 → 404 after 1 redirect
```

## Residual Risks

- **The sidecar container predates the R1 `completion.py` change**: the ⬇ button *inside* the served completion-page HTML still carries `http://localhost:28080/exports/…` until `python -m agentic_rag_mcp.deploy redeploy` + publish both "AGI Assistant" apps by explicit ID. The chat-answer links (the reported symptom) are renderer-rebuilt and already safe; the page-internal button follows after redeploy (it will then be root-relative and proxied — the same chain proven above).
- A human remote-browser click (⬇ / 👁 from a non-host machine) was not performed — the full chain was exercised by probe instead; the localhost→self failure mode is structurally eliminated by the same-origin rebuild, so this is a formality, but it hasn't literally been clicked.
- `agia.tvb.com.hk` hairpins unreliably from inside WSL (resolves to the host's own LAN IP; TLS reset) — an environment quirk to remember when probing, not a server defect; remote clients resolve it externally.
- Old conversations keep loopback links in their stored text; the renderer rebuilds them at render time by design — no migration needed.

## Recommendation

Verified — close the bug. The fix is proven end-to-end through the public edge for both the download and preview paths, with no regressions (410 frontend / 1,646+16 Python, typecheck/lint clean). Two closing formalties: run `python -m agentic_rag_mcp.deploy redeploy` and publish both apps by explicit ID so the container's page-internal ⬇ button matches the repo, then have a user click ⬇ and 👁 once from a remote machine as the final confirmation. If anything resurfaces, the next assessment starts from the live probes captured above.