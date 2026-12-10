# Bug Assessment: deck download/preview links unreachable — sidecar bakes localhost:28080 into answer URLs

- **Slug**: user-cannot-access-powerpoint-download-link
- **Created**: 2026-12-07
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: high

## Report (verbatim or summarized)

> user cannot access powerpoint download link, wrong powerpoint download url (localhost)

## Symptom

A user asks for a PowerPoint deck, the PPT-Master lane generates it, and the answer renders the deck link as the ⬇ Download / 👁 Preview-Edit action bar — but the underlying URLs are `http://localhost:28080/exports/<pid>/<stem>.pptx` / `http://localhost:28080/decks/<pid>/<stem>/`. Clicking them from any machine other than the WSL host fails (the browser resolves `localhost` to *itself*), so the deliverable is unreachable. Expected: the link opens/downloads the generated deck.

## Reproduction

1. From a browser on any machine other than the WSL sidecar host (e.g. via `https://agia.tvb.com.hk`), ask "generate a powerpoint about X".
2. PPT-Master generates the deck; the answer contains the deck URL built from `cfg.ppt_exports_url_base`.
3. Click ⬇ Download (or 👁 Preview-Edit) → `localhost:28080` → connection refused / wrong host. Same inside the preview page: its own "⬇ Download .pptx" button (`ppt/completion.py:136`) points at localhost.

[NEEDS CLARIFICATION: the exact user machine + one pasted failing URL from a live answer.]

## Suspected Code Paths

- `src/agentic_rag_mcp/config.py:120` — `ppt_exports_url_base: str = "http://localhost:28080/exports"` (default), overridable via `[ppt] exports_url_base`; the live `~/.config/agentic-rag-mcp/config.toml` has **no** `[ppt]` override → the localhost default is what runs.
- `src/agentic_rag_mcp/ppt/bridge.py:367,372-373` — builds the absolute deck URLs: download `f"{ppt_exports_url_base}/{project_id}/{name}"`, page `f"{page_root}/decks/{project_id}/{stem}/"` — both rooted at the loopback base.
- `src/agentic_rag_mcp/ppt/completion.py:106,136` — the completion page's own Download button bakes the same absolute `download_url` (second layer; slide `<img>` are relative and fine).
- `ai-chat-landing/lib/deck-url.ts:13-43` — `parseDeckLink` **trusts the href's origin** (`url.origin` at :28-29,38-39) and passes it through to the action bar; it does *not* rebuild same-origin.
- `ai-chat-landing/components/deck-actions.tsx:22,30` — the ⬇/👁 bar links straight at `downloadUrl`/`pageUrl` (localhost).
- `ai-chat-landing/lib/mcp-action-url.ts` + `app/mcp-action/[[...path]]/route.ts` — the **fixed precedent** (spec 052, bug `verification-screenshot-does-not-display`): `/mcp-action/` URLs are rebuilt same-origin and proxied to `127.0.0.1:28080` because 28080 is published on the WSL host only. The deck families never got this treatment; no `/exports` or `/decks` route exists in the Next app.
- `ai-chat-landing/lib/deck-url.test.ts:8-29` — existing tests *pin* the localhost origin round-trip, so they encode the defect and must be rewritten with the fix.

## Root Cause Hypothesis

The deck URL family missed the spec-052 same-origin rebuild + proxy treatment that the `/mcp-action/` family received. The sidecar config defaults `ppt_exports_url_base` to the loopback absolute URL (`config.py:120`) and the ppt bridge/completion code bake it into every deck URL; the Chat UI renderer (`parseDeckLink`) then trusts whatever origin the answer text carries instead of rebuilding it same-origin, and there is no Next.js proxy route for `/exports/` or `/decks/` to serve those paths from the sidecar. Because `:28080` is bound to the WSL host only, every remote browser resolves the baked `localhost` to itself and the links die. It worked only for a browser running on the WSL host itself, which masked it during local acceptance. Confidence: **high** — the defect is provable from code and config alone.

## Proposed Remediation

**Preferred** (mirror the spec-052 pattern end-to-end):

1. `lib/deck-url.ts`: `parseDeckLink` returns **root-relative, same-origin** paths only — `/exports/<pid>/<stem>.pptx` and `/decks/<pid>/<stem>/` — discarding the href's origin exactly like `mcpActionHref` does for `/mcp-action/` (the host in the answer text is never trusted).
2. Add Next.js proxy routes serving the two families by forwarding to `127.0.0.1:28080` (the Next server runs on the same WSL host, so it can reach the sidecar): `app/exports/[project]/[file]/route.ts` (stream the `.pptx`, pass through status/content-type, `no-store`) and `app/decks/[[...path]]/route.ts` (the completion page + its relative `slides/` assets resolve through it). Keep it traversal-safe (the route shape plus the sidecar's own `resolve_export` validation, matrix T25).
3. `ppt/completion.py:106` — make the page's Download button root-relative (`/exports/...`) so it survives the proxy; the slide `<img>` are already relative.

**Alternatives**:
- Config-side: set `[ppt] exports_url_base` to a public absolute origin — requires publishing a public route to the sidecar's exports anyway, leaks host topology into answers, and the renderer would still trust answer text. Rejected.
- Tool-side: have the ppt bridge return root-relative URLs — changes the tool-result contract; wider blast radius (Dify prompt copies, `tests/contract/test_ppt_completion_contract.py`), and the renderer still needs the proxy routes. Not necessary if the renderer-side rebuild is done.

**Files likely to change**:
- `ai-chat-landing/lib/deck-url.ts`
- `ai-chat-landing/lib/deck-url.test.ts`
- `ai-chat-landing/app/exports/[project]/[file]/route.ts` (new) + route test
- `ai-chat-landing/app/decks/[[...path]]/route.ts` (new) + route test
- `src/agentic_rag_mcp/ppt/completion.py` (page button → root-relative)

**Tests to add or update**:
- `lib/deck-url.test.ts`: a `http://localhost:28080/exports/...` (and `/decks/.../`) href parses to the **same-origin relative** link — origin dropped, path preserved; non-deck URLs unchanged.
- New route tests: proxy forwards to `127.0.0.1:28080`, passes status + `content-type` through, maps `ExportNotFound` → 404, sets `no-store`, and never leaks the loopback target in redirects/errors (same guarantees `app/mcp-action/[[...path]]` pins).
- Contract: `tests/contract/test_ppt_completion_contract.py` `decks_page()` — pin the root-relative Download button href.
- CDP acceptance: extend an existing script (or a small one) to click ⬇ and assert the request goes same-origin.

## Risks & Considerations

- The `/decks/` completion page is a full HTML page served by the sidecar; proxying HTML means its internal absolute links (if any beyond the ones already relative) must be audited — only the Download button is absolute today (`completion.py:136`).
- `deck-url.test.ts` currently *asserts* the localhost origin; the fix intentionally breaks those expectations — rewrite, don't preserve.
- Remote (spec-053) sessions still generate decks on the sidecar host (not the target machine); the proxy runs on the host either way, so targeting is unaffected.
- Answer text in history: old conversations keep localhost links; the renderer-side rebuild fixes them at render time (no data migration needed) — that's the strongest reason to prefer the renderer fix over a config change.
- Keep `Cache-Control` honest: pptx exports are immutable artifacts but the current sidecar serves them plainly; mirror whatever the `/mcp-action` proxy does (`no-store`) unless a caching decision is made deliberately.

## Open Questions

- [NEEDS CLARIFICATION: which user/machine hit this, and one pasted failing URL from a live answer]
- [NEEDS CLARIFICATION: should ⬇ Download force `download` attachment disposition through the proxy (the sidecar's own behavior), or open inline?]