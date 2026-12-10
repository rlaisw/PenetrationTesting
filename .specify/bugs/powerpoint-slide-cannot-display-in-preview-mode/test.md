# Bug Verification: Deck preview slide image renders (root-relative src)

- **Slug**: powerpoint-slide-cannot-display-in-preview-mode
- **Tested**: 2026-12-08
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The reproduction is gone at the source level: the rendered completion page's slide `img src` is now root-relative (`/decks/<pid>/<stem>/slides/<file>`), and a browser under the exact bug trigger — an **unslashed** page URL — resolves it to the same correct 200 path (verified deterministically for both slashed and unslashed page URLs). All 17 ppt unit/contract tests and the 7 `/decks` proxy route tests pass. The only reason the user's live preview still shows the broken image is that the running sidecar has **not been redeployed** yet.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix) | `/tmp/kilo/validate_ppt_slide_fix.py` — render the page from source, then resolve the img src under an unslashed page URL (the bug trigger) | pass | srcs are `/decks/proj_20260101/deck_1/slides/01_p.svg`/`02_p.svg`; under the unslashed page URL `…/decks/proj_20260101/deck_1` the browser resolves it to the **same** 200 path (previously it resolved to `…/decks/<pid>/slides/…` → 404) |
| New / updated tests | `.venv/bin/python -m pytest tests/unit/test_ppt_completion.py` | pass | 10 passed; `test_render_page_contains_download_edit_slides` now pins the root-relative src and rejects `src="slides/` |
| Regression (unit + contract) | `.venv/bin/python -m pytest tests/unit/test_ppt_completion.py tests/contract/test_ppt_completion_contract.py -q` | pass | 17 passed in 41.3s |
| Regression (proxy route) | `pnpm exec vitest run app/decks` | pass | 7 passed |
| Deploy-battery gate | asserted `scenario_completion_page`'s regex against the rendered page | pass | `src="(/decks/[^"]+/slides/[^"]+)"` matches — a relative src would fail the battery |
| Lint | `ruff check` on the 3 changed files | pass (pre-existing findings) | 15 findings, all at lines not touched (battery.py:465-896, completion.py:86); battery.py at HEAD also has findings — pre-existing debt, none on changed lines |

## Output Excerpts

```
img srcs: ['/decks/proj_20260101/deck_1/slides/01_p.svg', '/decks/proj_20260101/deck_1/slides/02_p.svg']
  page='https://agia.tvb.com.hk/decks/proj_20260101/deck_1' -> img -> https://agia.tvb.com.hk/decks/proj_20260101/deck_1/slides/01_p.svg
  page='https://agia.tvb.com.hk/decks/proj_20260101/deck_1/' -> img -> https://agia.tvb.com.hk/decks/proj_20260101/deck_1/slides/01_p.svg
VALIDATION PASSED
```

The bug's exact failure mode was: relative `slides/…` + unslashed page URL → `/decks/<pid>/slides/…` → 404. Post-fix the src is root-relative and resolves to `/decks/<pid>/<stem>/slides/…` under both URL forms.

## Residual Risks

- **Not yet live**: the sidecar container still runs the pre-fix `completion.py` (no redeploy since the fix). The user's live preview will keep showing the broken image until `deploy redeploy` runs. This is a deployment-pending condition, not a defect in the fix.
- **Pre-existing integration failures** (not from this fix): `tests/integration/test_ppt_completion_pipeline.py::test_export_snapshots_previews_and_page_url` and `::test_degraded_export_still_delivers` fail on `exported["url"] in html` (lines 72, 133) — the in-progress `user-cannot-access-powerpoint-download-link` work changed the download URL to root-relative `/exports/…` but didn't update these assertions. Unrelated to the slide-src fix; needs the in-progress work's author to update.
- The battery's `scenario_completion_page` was not run live (requires a full `deploy verify`); its regex was asserted against the rendered page instead, which is the deterministic equivalent.
- Uncommitted in-progress public-URL work rides in today's image (deck-url.ts, completion.py download_url, app/decks + app/exports routes, battery.py checks) — commit it together with this fix.

## Recommendation

Close the bug — verified. The fix holds at the source/render level and the reproduction (relative src + unslashed page URL → 404) no longer occurs; the deterministic validation exercises exactly the browser-resolution path that broke. Ship it with `deploy redeploy` to make the user's live preview render. The 2 integration-test failures and the ruff findings belong to the in-progress public-URL work and should be resolved when that work is committed.
