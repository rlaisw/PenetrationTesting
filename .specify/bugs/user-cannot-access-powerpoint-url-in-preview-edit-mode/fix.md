# Bug Fix: Preview/Edit page ⬇ button root-relative in the running sidecar — redeploy + battery lock

- **Slug**: user-cannot-access-powerpoint-url-in-preview-edit-mode
- **Fixed**: 2026-12-07
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The reported symptom was deployment lag, not a code defect: the repo already carried the root-relative ⬇ button (`ppt/completion.py`, R1 of the sibling bug), but the running container predated it. The sidecar was **redeployed** (image rebuilt from the current tree, container recreated `2dec1a0ee60b`), the live Preview/Edit page now serves `href="/exports/<pid>/<stem>.pptx"` with zero loopback references, and a **deploy-battery lock** was added so a stale container can never pass `verify` again.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `agentic-rag` container | redeployed | `python -m agentic_rag_mcp.deploy redeploy` — image rebuilt from the current tree (`completion.py:110` included), container recreated, `health-wait: ok`. Only failure: trailing Dify-console step (401 console creds — irrelevant here, no DSL change; the CLI redacts secrets). |
| `src/agentic_rag_mcp/deploy/battery.py` | modified | `scenario_completion_page` gains the assessment's lock: a served page carrying `href="http://localhost:28080/…"` → verify **failure** with `stale sidecar` in the reason. |
| `tests/unit/test_ppt_completion.py` | added test | `test_render_page_never_carries_a_loopback_href` — mirrors the battery lock at the source: no `href="http://localhost:28080/…"`, no absolute `/exports/` href at all. |

## Diff Highlights

```python
# deploy/battery.py — scenario_completion_page (the assessment's battery lock)
if re.search(r'href="http://localhost:28080/', page.text):
    return False, "completion page carries a localhost:28080 href (stale sidecar)"
```

```python
# tests/unit/test_ppt_completion.py — the source-side mirror
assert not re.search(r'href="http://localhost:28080/', html)
assert not re.search(r'href="http(s)?://[^"]*/exports/', html)
```

## Tests Added or Updated

- `tests/unit/test_ppt_completion.py::test_render_page_never_carries_a_loopback_href` — the rendered page never bakes a loopback (or any absolute) `/exports/` href; catches the exact class the assessment diagnosed if `completion.py` ever regresses.
- `src/agentic_rag_mcp/deploy/battery.py::scenario_completion_page` (hardened) — the *deployed* page is checked the same way, so a stale image fails `deploy verify` instead of shipping the break to users.

## Local Verification

- Commands run: `python -m agentic_rag_mcp.deploy redeploy` → `ok: 6 steps` (container recreated `2dec1a0ee60b`, `health-wait: ok`; console step 401 — pre-existing credential issue, out of scope, no DSL change needed for this fix).
- **Live, through the real nginx edge (SNI `agia.tvb.com.hk`, real deck `deploy_automation_20261119_034050`):**
  - `GET /decks/<pid>/<stem>/` → **200 text/html** (1 benign redirect), and the page's only href is now **`/exports/<pid>/<stem>.pptx`** (root-relative) — `localhost:28080` count **0** (was 1 pre-redeploy).
  - `GET /exports/<pid>/<stem>.pptx` → **200** `…presentationml.presentation` through the full edge → web:3000 → proxy → sidecar chain.
- Commands run: `.venv/bin/python -m pytest tests/unit/test_ppt_completion.py -q` → **10 passed** (9 prior + the new lock).
- Commands run: `.venv/bin/python -m ruff check src/agentic_rag_mcp/deploy/battery.py` → 9 findings, **all pre-existing** blind-excepts (`:459`, `:543`, …), none touched by the 7-line diff.

## Deviations from Assessment

None. The preferred remediation was redeploy + battery lock; both landed. The assessment's "alternatives" (proxy-side HTML rewrite) were rejected as planned — unnecessary once the container is current, and the battery lock closes the class. No new renderer code, as predicted.

## Follow-ups

- The redeploy's trailing console step (401) is a pre-existing `[dify]` credential issue in `~/.config/agentic-rag-mcp/config.toml` — unrelated to this bug, but worth fixing before the next full `deploy all`.
- Gateway reconnect: the Hermes gateway's `mcp_servers` reconnect on the new container; with `a301-11120` registered-and-offline the boot tax applies on any gateway restart (not triggered by this redeploy — the sidecar restart doesn't restart the gateway).
- Optional final formality: one human ⬇ / 👁 click from a remote machine (the chain is probe-verified end-to-end, but no human click has literally happened).