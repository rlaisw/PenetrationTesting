# Bug Fix: Deck preview slide image now renders (root-relative src)

- **Slug**: powerpoint-slide-cannot-display-in-preview-mode
- **Fixed**: 2026-12-08
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The deck completion page's slide `<img src>` was relative (`slides/<name>`), which broke under Next 16's trailing-slash strip (the page renders unslashed, so the browser resolved `slides/…` against `/decks/<project>/` and 404'd through the `/decks` proxy). Changed it to a **root-relative** `/decks/<project>/<stem>/slides/<name>` (mirroring the already-fixed root-relative download href), and updated the deploy battery to require that form so a relative src can never ship again.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `src/agentic_rag_mcp/ppt/completion.py` | modified | slide `img src` now `src="/decks/{project_id}/{stem}/slides/{name}"` (root-relative) |
| `tests/unit/test_ppt_completion.py` | modified | `test_render_page_contains_download_edit_slides` now asserts the root-relative `/decks/…/slides/…` src and asserts no bare `src="slides/` form |
| `src/agentic_rag_mcp/deploy/battery.py` | modified (scope expansion) | `scenario_completion_page` regex now requires `src="(/decks/[^"]+/slides/[^"]+)"` and fetches the slide via `urljoin(page_url, …)` — this is the deploy gate, which would otherwise reject the new root-relative src as "no slide asset"; also added `from urllib.parse import urljoin` |

## Diff Highlights

```python
# completion.py — root-relative slide src
f'<img src="/decks/{project_id}/{stem}/slides/{html.escape(name)}" '
f'alt="Slide {i}" loading="lazy"></div>'
```

```python
# battery.py — require the root-relative form (a relative src = battery fail)
m = re.search(r'src="(/decks/[^"]+/slides/[^"]+)"', page.text)
if not m:
    return False, "no root-relative slide asset in page"
slide = httpx.get(urljoin(exported["page_url"], m.group(1)), timeout=30)
```

## Tests Added or Updated

- `tests/unit/test_ppt_completion.py::test_render_page_contains_download_edit_slides` — now pins `/decks/proj_20260101/deck_1/slides/01_p.svg` and `…/02_p.svg`, and asserts `'src="slides/' not in html`.

## Local Verification

- `.venv/bin/python -m pytest tests/unit/test_ppt_completion.py -q` → **10 passed**
- `.venv/bin/python -m pytest tests/contract/test_ppt_completion_contract.py -q` → **7 passed**
- `pnpm exec vitest run app/decks` (the `/decks` proxy route) → **7 passed**
- `.venv/bin/python -m py_compile src/agentic_rag_mcp/ppt/completion.py src/agentic_rag_mcp/deploy/battery.py` → ok
- Reproduction check (unchanged code path, confirmed earlier): `…/decks/<pid>/slides/<file>` → 404, `…/decks/<pid>/<stem>/slides/<file>` → 200 — the root-relative src now always requests the 200 form.

## Deviations from Assessment

- **Scope expansion**: `src/agentic_rag_mcp/deploy/battery.py` was added to the change set (the assessment listed it only as "optional"). It was *required*: the battery's `scenario_completion_page` greps `src="(slides/[^"]+)"`, which no longer matches the root-relative src, so the deploy gate would fail on a correct build. The battery now *requires* the root-relative form, locking the fix.
- **Pre-existing failures (not from this fix)**: `tests/integration/test_ppt_completion_pipeline.py::test_export_snapshots_previews_and_page_url` and `::test_degraded_export_still_delivers` fail asserting `exported["url"] in html` (lines 72, 133). These were already broken in the working tree by the in-progress `user-cannot-access-powerpoint-download-link` work, which changed `completion.py`'s `download_url` to root-relative `/exports/…` without updating this integration test. Unrelated to the slide-src fix; left for that work's author.

## Follow-ups

- **Ship it**: the running sidecar still has the pre-fix `completion.py` — redeploy to make the preview fix live (same `deploy redeploy`; the Dify console-credential issue from earlier still blocks the publish step, but this is a sidecar-only change so the sidecar rebuild ships it).
- **In-progress work hygiene**: the uncommitted public-URL work (deck-url.ts, completion.py download_url, new app/decks + app/exports routes, battery.py checks) is what this bug and the earlier `antv-infographic`/`chat-journey` battery failures stem from. Commit it together, and fix the two stale `test_ppt_completion_pipeline.py` assertions for `exported["url"] in html` (expect `/exports/…` now, not the absolute `http://test/exports/…`).
- Optionally update the battery's `scenario_completion_page` to also exercise the *unslashed* page URL (the browser's real path) — the root-relative src already makes it resolve correctly, but the battery currently validates the slashed page only.
