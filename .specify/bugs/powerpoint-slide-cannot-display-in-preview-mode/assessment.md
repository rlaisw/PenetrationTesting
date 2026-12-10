# Bug Assessment: PowerPoint slide image does not display in deck preview mode

- **Slug**: powerpoint-slide-cannot-display-in-preview-mode
- **Created**: 2026-12-08
- **Source**: pasted text + attached screenshot; referenced page URL `https://agia.tvb.com.hk/decks/ftp_server_explained_20261208/ftp_server_explained_20261208_040119` (host `agia.tvb.com.hk` — the project's own deployment host; treated as user-supplied own-stack evidence, not untrusted external content)
- **Verdict**: valid
- **Severity**: medium

## Report (verbatim or summarized)

> "powerpoint slide cannot display in preview mode"

Screenshot: the deck "PowerPoint deck ready" page renders (title, ⬇ Download .pptx, ✎ Edit — ask in chat, "Page 1") but the slide thumbnail shows a **broken-image icon** next to "Slide 1" — the slide image failed to load.

## Symptom

The deck preview page loads but its slide `<img>` shows a broken image. Expected: the slide thumbnail renders inline. The page is served at `/decks/<project>/<stem>` (no trailing slash in the browser's address bar), and its slide `<img src="slides/<name>">` is **relative**, so the browser resolves it against `/decks/<project>/` — dropping the `<stem>` segment — and the `/decks` proxy 404s the resulting path.

## Reproduction

1. Generate a deck (e.g. "explain ftp server") and open the deck preview page — served by the Chat UI `/decks` proxy at `https://agia.tvb.com.hk/decks/<project>/<stem>` (the address bar shows **no trailing slash**).
2. The page HTML contains `<img src="slides/01_what_is_an_ftp_server.svg">` (relative).
3. Because the page URL lacks a trailing slash, the browser resolves it to `…/decks/<project>/slides/01_…svg` (the `<stem>` segment is lost).
4. That path is outside the deck-family shape the proxy accepts → **404 → broken image**.
   Verified live: `…/decks/ftp_server_explained_20261208/slides/01_what_is_an_ftp_server.svg` → **404**, whereas `…/decks/ftp_server_explained_20261208/ftp_server_explained_20261208_040119/slides/01_what_is_an_ftp_server.svg` → **200**.

## Suspected Code Paths

- `src/agentic_rag_mcp/ppt/completion.py:122` — `f'<img src="slides/{html.escape(name)}" …'` — the **relative** slide `src`. This is the defect. (The same file already renders the ⬇ download href root-relative at `:103-107` — the relative `img src` was overlooked.)
- `ai-chat-landing/app/decks/[[...path]]/route.ts` — the `/decks` proxy: `DECKS_RE = ^/decks/(SEG)/(SEG)(?:/slides/SEG\.(?:png|svg))?/?$` only accepts `<pid>/<stem>[/slides/<file>]`; the browser's `<pid>/slides/<file>` (4 segments) is correctly 404'd. The route's comment documents that "Next 16 308-strips a trailing slash before this handler runs", which is what leaves the page at an unslashed URL.
- `ai-chat-landing/lib/deck-url.ts` (modified) — the in-progress work already made the download/page links root-relative; the preview `img` path was not covered.

## Root Cause Hypothesis

The deck completion page's slide `<img src="slides/…">` is relative, but Next 16 strips the trailing slash from the `/decks/<pid>/<stem>/` URL, so the page renders at `/decks/<pid>/<stem>` (no slash). A relative `slides/…` resolves against the page's parent directory `/decks/<pid>/`, producing `/decks/<pid>/slides/…`, which the `/decks` proxy (correctly) 404s because it is not a valid deck asset path. The in-progress public-URL fix (the `user-cannot-access-powerpoint-download-link` work) fixed the `.pptx` download href and the deck-page link to be root-relative, but left the slide `img src` relative — so it breaks for every real browser. Confidence: **high** (confirmed by the live 404 vs 200 on the two resolutions, plus the relative-vs-trailing-slash analysis and the proxy's `DECKS_RE`).

## Proposed Remediation

**Preferred**: make the slide `img src` root-relative absolute in `render_completion_page`, mirroring the download-href fix already there:

```python
# completion.py:122
f'<img src="/decks/{project_id}/{stem}/slides/{html.escape(name)}" alt="Slide {i}" loading="lazy">'
```

A root-relative `/decks/<pid>/<stem>/slides/<file>` resolves correctly whether or not the page URL has a trailing slash, and it is valid on both the sidecar's direct page (`http://localhost:28080/decks/…` → the sidecar serves its own `/decks/<pid>/<stem>/slides/<file>`) and the Chat UI `/decks` proxy (which passes that shape through unchanged — route.ts already supports `…/slides/<file>`).

**Alternatives**:
- Add a canonical trailing slash to the served page (e.g. route-level redirect) — fights Next 16's 308-strip; not the right lever.
- Use `./slides/…` — still resolves against `/decks/<pid>/` when unslashed; does not fix it.

**Files likely to change**:
- `src/agentic_rag_mcp/ppt/completion.py`
- `tests/unit/test_ppt_completion.py` (already modified in the in-progress work)

**Tests to add or update**:
- Unit (test_ppt_completion.py): assert the rendered slide `src` starts with `/decks/<project>/<stem>/slides/` (root-relative), not a bare `slides/` prefix.
- Optional: extend the battery's `scenario_completion_page` to fetch the slide via the *unslashed* page URL resolution (the browser's actual path) and assert 200 — this is what the current battery misses (it checks the src string and the slashed-direct fetch, both of which pass while the browser path 404s).

## Risks & Considerations

- The change affects the sidecar's own direct completion page too — but the sidecar serves `/decks/<pid>/<stem>/slides/<file>`, so the root-relative path works there as well.
- The battery's `completion-page` scenario currently passes because it does not exercise the unslashed browser resolution — the test gap above is what allowed this to ship green.
- This is part of the uncommitted in-progress public-URL work (currently live because today's `deploy redeploy` built from the working tree); the fix belongs with that work and should be committed with it.

## Open Questions

- [NEEDS CLARIFICATION: whether the deck page link the user clicked had a trailing slash in the chat answer (deck-url.ts now emits `/decks/<pid>/<stem>/`) — Next 16 strips it regardless, so the relative `img src` breaks either way; this only affects how the user first lands on the page.]
