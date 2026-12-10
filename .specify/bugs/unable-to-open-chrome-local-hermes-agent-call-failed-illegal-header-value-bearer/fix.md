# Bug Fix: Signed-in desktop lanes — provision token wired, guarded, and deploy-enforced

- **Slug**: unable-to-open-chrome-local-hermes-agent-call-failed-illegal-header-value-bearer
- **Fixed**: 2026-12-09
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

The sidecar container now carries `HERMES_PROVISION_TOKEN` (byte-identical to the Chat UI's `PROFILES_PROVISION_TOKEN`), so signed-in desktop lanes no longer crash on a bare `Bearer ` header. Two guards make the failure class impossible to ship again: `ensure_profile` refuses honestly on an empty token (a `ProfileError`, never a raw httpx ValueError), and the deploy **fails loudly** when the token is missing instead of silently creating a token-less container.

## Changes

| File | Change | Notes |
|------|--------|-------|
| `src/agentic_rag_mcp/hermes_profiles.py` | modified | new `profile_provision_unconfigured` error code + guard in `ensure_profile`: empty token → honest `ProfileError` **before** any request is built (never the raw `Illegal header value b'Bearer '` ValueError) |
| `src/agentic_rag_mcp/deploy/docker_ops.py` | modified | `recreate_container` **requires** `HERMES_PROVISION_TOKEN` — raises a clear RuntimeError (naming both env var names and the fix) instead of silently omitting it from the container env |
| `ai-chat-landing/lib/profiles/errors.ts` | modified | parity: the new code added to the TypeScript error table (type union + table) — the parity tests pin the two taxonomies together |
| `tests/unit/test_hermes_profiles.py` | added test + updated | `test_ensure_empty_token_refuses_honestly_never_builds_header` (refusal + zero requests); snapshot count 16→17 |
| `tests/unit/test_deploy_docker_ops.py` | added 2 tests + updated | existing recreate tests now set the token (required); `test_recreate_without_provision_token_fails_loudly` (refusal + no container ever created); the documents-mount test now also asserts the token rides the container env |

## Diff Highlights

```python
# hermes_profiles.ensure_profile — refuse before building the bare header
if not cfg.provision_token.strip():
    raise ProfileError("profile_provision_unconfigured")

# docker_ops.recreate_container — required, never silently skipped
if not os.environ.get("HERMES_PROVISION_TOKEN"):
    raise RuntimeError(
        "HERMES_PROVISION_TOKEN is not set in the deployer's environment — … "
        "Export it (the same value as the Chat UI's PROFILES_PROVISION_TOKEN), "
        "then re-run the deploy.")
```

## Tests Added or Updated

- `tests/unit/test_hermes_profiles.py::test_ensure_empty_token_refuses_honestly_never_builds_header` — empty token → `ProfileError("profile_provision_unconfigured")`, zero HTTP requests (the mock transport records none).
- `tests/unit/test_deploy_docker_ops.py::test_recreate_without_provision_token_fails_loudly` — missing token → RuntimeError naming both variables, and no `docker run` ever executes.
- Existing recreate tests updated: the token is required, and its container-env flag is asserted.
- Parity: `PROFILE_ERRORS` snapshot 16→17; the TS table matches (`test_ts_error_table_parity`, `test_error_table_parity_snapshot`).

## Local Verification

- `.venv/bin/python -m pytest tests/unit/test_hermes_profiles.py tests/unit/test_deploy_docker_ops.py tests/unit/test_mcp_action_actions.py -q` → **152 passed**
- `pnpm typecheck` (ai-chat-landing) → clean
- `ruff check` on changed files → all findings pre-exist at untouched lines (HEAD comparison); changed lines are clean
- **Deployment (live)**: `deploy redeploy` with the token exported → build ✓, recreate ✓ (950e36983031), health-wait ✓ (console-login 401 remains the standing Dify-credential issue; the sidecar-only fix ships without it). Verified in the new container:
  - `HERMES_PROVISION_TOKEN` present and **byte-identical** to the Chat UI's loaded value (python bytes-compare, no secrets printed)
  - all three session fixes baked into the image: provision guard (2 refs), `windows-mcp-deferred-user-active` classification, root-relative ppt slide src — the hot-patches are gone; the image is the source of truth again
  - `healthz: 200`
- **The guard proved itself live**: a mangled quoting attempt produced a token-less deploy and the new `docker_ops` check refused the deploy with its guidance message instead of shipping the broken container — exactly the failure class this fix exists to prevent.

## Deviations from Assessment

None — all three remediation layers applied as proposed (token wiring, deploy enforcement, boundary guard). Note: the deployer's-shell reading of the token required dotenv-style quote stripping; the helper used python extraction to avoid shell-quoting hazards.

## Follow-ups

- **Live test**: the user should retry the signed-in "open chrome" prompt from their machine — the profile lane now resolves with the real token and the launch lane should run (the ~60–74 s remote launch turns are expected latency; the earlier Stop presses were separate).
- The Dify console password reset remains the only standing deploy-pipeline gap (blocks the DSL publish step only).
- Consider documenting the token extraction in DEPLOY.md (export `HERMES_PROVISION_TOKEN` matching `PROFILES_PROVISION_TOKEN` in `ai-chat-landing/.env.local`, dotenv quote rules apply) so future deploys carry it.
- The earlier "turn was cancelled" rows (user pressing Stop during long remote launches) are launch-lane latency, not this defect — a UX note for the operator if users routinely stop early.
