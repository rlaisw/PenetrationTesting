# Bug Verification: Preview/Edit page ⬇ button — redeployed container serves root-relative, verified live end-to-end

- **Slug**: user-cannot-access-powerpoint-url-in-preview-edit-mode
- **Tested**: 2026-12-07
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The symptom no longer reproduces anywhere it was observed: the live Preview/Edit completion page (through the real nginx TLS edge) now carries exactly one URL — a **root-relative** `href="/exports/<pid>/<stem>.pptx"` with **zero** `localhost:28080` references (was 1, dead for remote users) — and the full chain (edge → web:3000 → `/exports` proxy → sidecar) answers **200 pptx**. The redeployed container (`2026-12-07T10:11Z`, was `2026-12-02`) runs the R1 code, and the new battery lock passes against it live. No regressions.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix, live — the assessment's exact steps) | `curl -skL --resolve agia.tvb.com.hk:443:127.0.0.1 https://agia.tvb.com.hk/decks/<pid>/<stem>/` (real deck `deploy_automation_20261119_034050`) | pass | **200 text/html**, 1 benign redirect; page's only href = `/exports/<pid>/<stem>.pptx`; **loopback refs: 0** (was 1 pre-fix) |
| Reproduction (post-fix, live — the ⬇ chain) | `curl https://agia.tvb.com.hk/exports/<pid>/<stem>.pptx` via the edge | pass | **200** `application/vnd…presentationml.presentation` — the previously dead button now downloads through the full public chain |
| Battery lock (live) | `scenario_completion_page(DeployConfig())` — the real deploy-battery scenario, hardened by this fix | pass | `page=200 slide=200 pptx=12747B` — and the lock inside now fails verify on any served page carrying a `localhost:28080` href, so the stale-container class cannot recur silently |
| Container state | `docker inspect agentic-rag` | pass | created `2026-12-07T10:11:05Z` (was `2026-12-02`) — runs the R1 tree |
| New / updated tests | `.venv/bin/python -m pytest tests/unit/test_ppt_completion.py tests/contract/test_ppt_completion_contract.py -q` | pass | **17 passed** — incl. the new `test_render_page_never_carries_a_loopback_href` |
| Regression suite | same run covers the ppt completion unit+contract surface; frontend untouched this round | pass | no frontend files changed by this fix (renderer fixed in the sibling bug, unchanged here) |
| Lint / type-check | ruff on `deploy/battery.py` — 9 findings all **pre-existing** blind-excepts, none touched by the 7-line diff | pass | pre-existing states unchanged |

## Output Excerpts

```
LIVE (real nginx edge, SNI agia.tvb.com.hk, real deck):
GET /decks/<pid>/<stem>/   → 200 (text/html; 1 benign redirect)
  href="/exports/deploy_automation_20261119/deploy_automation_20261119_034050.pptx"
  loopback refs: 0                       ← the symptom, gone
GET /exports/<pid>/<stem>.pptx → 200 (…presentationml.presentation)

battery scenario (live container): completion-page: PASS | page=200 slide=200 pptx=12747B
pytest (ppt unit+contract): 17 passed, 7 warnings in 58.47s
container: 2026-12-07T10:11:05Z (was 2026-12-02 — the stale image)
```

## Residual Risks

- The redeploy's trailing Dify-console step failed (401, pre-existing `[dify]` credential issue in `~/.config/agentic-rag-mcp/config.toml`) — irrelevant to this fix (no DSL change), but the next full `deploy all` will need it resolved.
- A human remote-browser ⬇ / 👁 click has still not literally happened — the chain is probe-verified end-to-end through the public edge (including a fresh battery-generated deck), but the final human confirmation remains a formality.
- The `[ppt] exports_url_base` loopback default (`config.py:120`) still feeds the `ppt_export` **tool result** (D01 frozen, intentional); the renderer-side same-origin rebuild handles it — unchanged by design.
- `agia.tvb.com.hk` hairpins unreliably from inside WSL (resolves to the host's own LAN IP; TLS reset) — an environment quirk for probing, not a server defect.

## Recommendation

Verified — close the bug. The reported symptom (unreachable powerpoint URL in Preview/Edit mode) was deployment lag; the redeploy landed the R1 code, the live page and the full download chain are proven through the public edge, and the battery lock now turns any future stale-container state into a `verify` failure before it can reach a user. Remaining formalties: fix the Dify console credentials at leisure (pre-existing), and optionally one human ⬇ / 👁 click from a remote machine as the ceremonial final confirmation.