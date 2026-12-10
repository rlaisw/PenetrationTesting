# Bug Verification: Signed-in desktop lanes — token wired, guard live, no crash path

- **Slug**: unable-to-open-chrome-local-hermes-agent-call-failed-illegal-header-value-bearer
- **Tested**: 2026-12-09
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The crash path is eliminated in the running production container: an empty provision token now produces the honest `profile_provision_unconfigured` refusal (never the raw `Illegal header value b'Bearer '` ValueError), the container's token is wired and byte-identical to the Chat UI's expected value, and the full 1655-test battery passes with the 4 new regression tests included.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix, live container) | `ensure_profile` in `agentic-rag` with an empty-token config — the exact crash path | pass | `empty-token path: honest refusal — profile_provision_unconfigured \| Assistant profile routing is missing its provision token…` — no raw ValueError, no request built |
| Wiring (live container) | `ProfilesConfig.from_env()` in the container | pass | `wired token non-empty: True`; byte-identical to the Chat UI's loaded `PROFILES_PROVISION_TOKEN` (python bytes-compare, fix phase) |
| New / updated tests | `pytest tests/unit/test_hermes_profiles.py` + `tests/unit/test_deploy_docker_ops.py` | pass | 13 + 3 passed (empty-token refusal with zero requests; deploy loud-failure with no container created; token-rides-env assertion) |
| Regression suite | `pytest tests/unit tests/contract -q` | pass | **1655 passed in 6:34** (1651 prior + 4 new) — includes mcp_action (136), ppt completion (17), fleet writer/route, MCP contracts |
| Lint / type-check | `ruff check` changed files; `pnpm typecheck` | pass (pre-existing findings) | ruff findings pre-exist at untouched lines (HEAD-compared in fix phase); TS typecheck exit 0 |

## Output Excerpts

```
wired token non-empty: True
empty-token path: honest refusal — profile_provision_unconfigured | Assistant profile routing is missing its provision token…
1655 passed, 191 warnings in 394.37s
typecheck exit: 0
```

## Reproduction scope (stated plainly)

The automated equivalent of the assessment's reproduction was exercised live: the exact failing code path (`ensure_profile` with an empty token, inside the running production container) now refuses honestly, and the real token is wired and byte-matched to the endpoint that validates it. NOT exercised: a real signed-in user's end-to-end chat turn (it would provision a real profile and run a ~60–74 s desktop turn on the user's machine) — that is the user's retry, which this fix unblocks.

## Residual Risks

- The standing Dify console-password 401 still blocks the deploy's DSL publish step (unrelated to this fix; the sidecar rebuild + recreate that this fix needed completes before it).
- Signed-in launch turns remain slow (~60–74 s remote agent turns) — expected latency, not a defect; users pressing Stop early produce "the turn was cancelled" rows.
- The deploy now hard-fails without `HERMES_PROVISION_TOKEN` in the deployer's shell — operators must export it (matching the Chat UI's `PROFILES_PROVISION_TOKEN`, dotenv quote rules) on every deploy; worth a DEPLOY.md note.

## Recommendation

Close the bug — verified. The crash is unreachable (live guard), the wiring is correct (byte-matched token in the deployed container), the deploy can never again silently ship a token-less container, and the full battery is green. Ask the user to retry the signed-in "open chrome" prompt as the final end-to-end confirmation.
