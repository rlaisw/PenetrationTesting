# Bug Verification: Compound open+search prompt runs both lanes in one turn

- **Slug**: cannot-do-multi-steps-request
- **Tested**: 2026-12-09
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

The original symptom no longer reproduces: a live compound prompt ("open chrome browser, type '<query>' at search-bar, then display the result") driven through the production chatflow executed **both lanes in one turn** — `launch-app` opened Chrome (audit 03:27:10, "Chrome launched") and the server-side browser lanes searched and read the result (03:27:11–19), with the 49-second answer reporting both per the new rule. The published workflows of both AGI Assistant twins carry the amendment, and the contract tests pin it.

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| Reproduction (post-fix, LIVE production turn) | compound prompt via `POST /v1/chat-messages` (blocking) through the production Chat UI lane app | pass | status 200, 49 s; the agent's reasoning quotes the compound amendment and calls `hermes_launch_app(task="open chrome")` + `browser_navigate_v2` + `browser_read_v2` in the same turn; audit rows: **launch-app executed** ("Chrome launched") + browser-navigate/read ×2 executed; Chrome opened on the host desktop (local origin) — the previously-dropped launch step now runs |
| Published-workflow check | Dify DB: published workflows containing the clause, per app | pass | 194e1edf (production lane): 1 published version; 7863fbe2 (problem-bug twin): 2 |
| New / updated tests | `pytest tests/contract/test_dsl_compound_browser_routing.py -q` | pass | 2 passed — the decomposition clause and the intact no-desktop-automation line |
| Regression suite | `pytest tests/contract/test_dsl_compound_browser_routing.py tests/contract/test_fleet_registration_contract.py -q` (fix phase, same state) | pass | 9 passed; no Python source changed in this fix (yml + spec md + contract tests only) |
| Lint / type-check | n/a | n/a | no Python/TS source changed |

## Output Excerpts

```
status: 200 elapsed: 49s
answer: "…Per spec 037 compound amendment: 'open chrome and type X in the search bar'
means: open Chrome on the user's machine (launch lane, launch only) AND
browse-and-read server-side… I need to call hermes_launch_app(task='open chrome')
and browser_navigate_v2 + browser_read_v2 in the same turn…"

2026-12-09T03:27:10 | launch-app         | executed | Chrome launched…
2026-12-09T03:27:11 | browser-navigate-v2 | executed | page.goto(bing search…)
2026-12-09T03:27:13 | browser-read-v2    | executed | (bing result read)
2026-12-09T03:27:17 | browser-navigate-v2 | executed | page.goto(timeanddate…)
2026-12-09T03:27:19 | browser-read-v2    | executed | (weather read)
```

## Reproduction scope (stated plainly)

The assessment's reproduction was exercised for real: the exact compound prompt was sent through the **production** chatflow and the full multi-step behavior observed end-to-end (both audit lanes, the answer text, and the visible Chrome window on the host desktop — this test turn's own side effect; close it when convenient). What remains for the user: the same turn from **a301-11120** (remote origin), which additionally exercises the remote launch routing — the user's retry confirms it on their machine.

## Residual Risks

- The live test opened a Chrome window on the host desktop (local origin) — expected behavior, not a defect; close it.
- Remote compound turns take ~60–74 s for the launch plus the server-side search — expect the longer wait; pressing Stop cancels honestly.
- The remote launch requires the target desktop unlocked (`control-unavailable` refusal otherwise — already honest).
- The agent's answer on this turn began with a `\md` reasoning prefix — a rendering quirk seen before, out of this bug's scope.

## Recommendation

Close the bug — verified. The multi-step intent now works in one process: the browser opens on the requesting machine, the search runs server-side, and the answer reports both honestly. The user's retry from a301-11120 is the final confirmation on a remote origin.
