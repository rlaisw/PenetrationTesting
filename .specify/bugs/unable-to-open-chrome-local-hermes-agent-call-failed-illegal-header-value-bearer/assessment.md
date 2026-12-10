# Bug Assessment: Signed-in desktop lanes crash with "Illegal header value b'Bearer '" — missing HERMES_PROVISION_TOKEN in the sidecar

- **Slug**: unable-to-open-chrome-local-hermes-agent-call-failed-illegal-header-value-bearer
- **Created**: 2026-12-09
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: high

## Report (verbatim)

> "I wasn't able to open Chrome — the local Hermes agent call failed before anything ran
> Error: Illegal header value b'Bearer "

## Symptom

A signed-in user's Hermes desktop-lane prompt ("open chrome browser" from a301-11120) fails with the raw internal error `Illegal header value b'Bearer '` relayed by the agent. Expected: the launch lane runs (or refuses honestly). Actual: the tool call crashes before the gate or anything else executes ("before anything ran" is literally true). Anonymous sessions and the deploy battery still work — which is why the last `deploy verify` passed while every signed-in desktop-lane call is broken.

## Reproduction

1. Sign in to the Chat UI (spec 050) and send a desktop-lane prompt, e.g. "open chrome browser", from any machine.
2. The Dify DSL binds `hermes_slug`/`hermes_oid`/`hermes_email` into the tool call; the sidecar's `hermes_launch_app` (server.py:1059) calls `_profile_scope(slug, oid, email)` → `_resolve_profile` → `resolve_profile_context` → `ensure_profile` (cache miss).
3. `ensure_profile` (hermes_profiles.py:131-132) POSTs to the Chat UI's `/api/profiles/ensure` with `Authorization: Bearer {cfg.provision_token}` — but `HERMES_PROVISION_TOKEN` is **not set in the sidecar container** (verified: only `HERMES_PROFILES_DIR` is present), so `_ProfilesConfig.from_env()` (hermes_profiles.py:65) yields the empty-string default.
4. httpx refuses to send the bare `Bearer ` header (trailing space) and raises `ValueError: Illegal header value b'Bearer '` — **not** an `httpx.HTTPError`, so it escapes `ensure_profile`; **not** a `_ProfileError`, so it escapes `_profile_scope`'s catch (server.py:1122 `except _ProfileError`) — the tool call crashes and the agent relays the raw text.
5. Verified in the Dify DB: the 02:09:05/02:09:56 answers contain the exact error and the agent's reasoning about the identity template variables. Anonymous-path attempts minutes earlier (01:57, 02:07) did reach running turns (audited) — those were cancelled by the user pressing Stop while the remote launch turn ran (~60–74 s), a separate UX matter.

## Suspected Code Paths

- `src/agentic_rag_mcp/hermes_profiles.py:131-132` — `ensure_profile` builds `Bearer {cfg.provision_token}` with no empty-token guard; the resulting ValueError escapes.
- `src/agentic_rag_mcp/hermes_profiles.py:64-65` — `from_env` defaults `HERMES_PROVISION_TOKEN` to `""`.
- `src/agentic_rag_mcp/server.py:1059-1126` — `hermes_launch_app`: `_profile_scope` is wrapped in `except _ProfileError` only (the ValueError bypasses it); the same pattern guards the other Hermes desktop lanes.
- `src/agentic_rag_mcp/deploy/docker_ops.py:102-103` — the deploy passes `HERMES_PROVISION_TOKEN` into the container **only if present in the deployer's shell**; it was absent at the last `deploy redeploy` (2026-12-08 11:05), silently dropping it.
- `ai-chat-landing/app/api/profiles/ensure/route.ts:23` + `ai-chat-landing/lib/profiles/config.ts:19` — the counterpart: the Chat UI endpoint REQUIRES a matching `PROFILES_PROVISION_TOKEN` (set in `.env.local`); the sidecar's half of this contract is the missing piece.

## Root Cause Hypothesis

A half-wired spec-051 deployment: the provision-token contract exists on the Chat UI side (`PROFILES_PROVISION_TOKEN` required and set), but the sidecar's `HERMES_PROVISION_TOKEN` was silently omitted from the container at the last recreate because `docker_ops.py` forwards it from the deployer's shell env only. Every profile-scoped (signed-in) desktop-lane call since the 2026-12-08 11:05 recreate then crashes in `ensure_profile` with a bare `Bearer ` header — an httpx ValueError that escapes both the httpx and `_ProfileError` handlers and reaches the user as a raw internal error. Anonymous sessions take the legacy path (`_profile_scope` → `(None, None)` → shared key) and work, masking the break from the deploy battery. Confidence: **high** — container env verified, code path traced end-to-end, and the exact error text recovered from the Dify conversation.

## Proposed Remediation

**Preferred** — three layers, smallest to most durable:

1. **Wire the token (immediate)**: export `HERMES_PROVISION_TOKEN` (the same value as the Chat UI's `PROFILES_PROVISION_TOKEN`) in the deployer's environment, then `deploy redeploy` so the recreated container carries it. Note the rebuild also bakes the current working-tree fixes (ppt slide src, mcp_action error classifications) that exist only as hot-patches today.
2. **Make the deploy loud (durable)**: `docker_ops.py` should treat `HERMES_PROVISION_TOKEN` as a required credential — fail the redeploy with a clear message when it's missing from the shell and from the sidecar config, instead of silently creating a token-less container (silent optional-env is how this shipped broken).
3. **Harden the boundary (defense)**: `ensure_profile` must refuse honestly when `provision_token` is empty — raise `ProfileError("profile_provision_unconfigured")` *before* the POST — so the tool returns the honest refusal (the `_ProfileError` path already relays it) instead of a raw ValueError, and the user sees "profile routing is misconfigured — the operator must set the provision token" rather than `Illegal header value`.

**Alternatives**:
- Skip `ensure_profile` when the profile already exists (read the key from the profiles mount directly; the Chat UI provisions at sign-in per spec 051) — removes the ensure call from the steady-state hot path, but the first-turn and TTL-expiry cases still need ensure; keep it as a complement, not a replacement for the guard.
- Catch broad exceptions around `_profile_scope` — wrong layer; the honest-refusal guard in `ensure_profile` is the correct seam.

**Files likely to change**:
- `src/agentic_rag_mcp/hermes_profiles.py` (empty-token guard)
- `src/agentic_rag_mcp/deploy/docker_ops.py` (require, don't optionally skip, the token)
- `tests/unit/test_hermes_profiles.py` (or the profiles test file) + a deploy env test

**Tests to add or update**:
- Unit: `ensure_profile` with an empty `provision_token` raises `ProfileError` (the honest refusal) — never reaches httpx, never a raw ValueError.
- Unit: `hermes_launch_app`'s profile path with the unconfigured token returns the sanitized refusal envelope.
- Contract: the deploy's container-env generation includes `HERMES_PROVISION_TOKEN` or fails loudly when absent.

## Risks & Considerations

- The container **recreate** required by fix 1 discards the current hot-patches unless the image is rebuilt from the working tree — run `deploy redeploy` (which rebuilds from source, containing those fixes), never a bare `docker rm`+`run` from the old image.
- The token is a secret: pass it via the operator's environment or a root-only file; never commit it; the deploy CLI's redaction already covers env output.
- The Dify publish step of the redeploy remains blocked by the standing console-password issue — the sidecar rebuild + container recreate (which is what this fix needs) completes before that step fails, as observed on 2026-12-08.
- User-visible scanning: the earlier "the turn was cancelled" attempts (user pressing Stop during ~60–74 s remote launch turns) are expected launch-lane latency, not part of this defect — worth a UX note, not a code change.

## Open Questions

- [NEEDS CLARIFICATION: did the sidecar container ever carry `HERMES_PROVISION_TOKEN` (i.e., did signed-in desktop lanes work before the 2026-12-08 11:05 recreate), or was spec 051's token wiring never completed?]
- [NEEDS CLARIFICATION: where the operator prefers the durable token to live — the deployer's shell profile, a root-only file read by docker_ops, or the sidecar config dir.]
