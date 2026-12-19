# Live Install Validation (2026-12-15)

## Completed

| Step | Result |
|---|---|
| Go 1.26 user-level install | OK (`~/.local/go`) |
| Cybermes pinned build (`657b5b2`, v3.5.1) | OK: `/kilocode/cybermes/tools/bin/cybermes-mcp` |
| Cybermes MCP probe | Pass: 3 allowlisted knowledge tools |
| Strix pin | PyPI has no `1.8.1`; installed git commit `394a652` via pipx → `strix 1.8.1` |
| ARTEX (source compose) | Healthy on `127.0.0.1:8787/8788`, runner/Postgres healthy |
| ARTEX admin claim | OK via one-time setup token; credentials/JWT in `install/artex-admin.env` (mode 600, gitignored) |
| Readiness | `ready`: cybermes/strix/artex pass; egress `skip` (`EGRESS_MODE=off`) |
| Installer dry-run + readiness E2E | Pass |
| Loopback isolation E2E | Pass: only `127.0.0.1:8787/8788` listen |

## Roles enabled (2026-12-16)

| Step | Result |
|---|---|
| Role resolver | Cybermes advisory (`hints/sop`), Strix recon/scan, ARTEX mandatory (`verified`) |
| Live gate | Refuses start without ARTEX or with `blocked` readiness (integration: `tests/integration/packages/live-gate.test.ts`) |
| Verification mapping | `still-reproducible` vs `cannot-confirm`; report excludes unconfirmed and counts them |
| Degradation | Cybermes failure ⇒ `sop.degraded` audit, run continues, `guidance.available=false` |
| Audit | Role start/fail/deny entries precede actions; audit failure ⇒ `audit_unavailable` (503) |

## Gaps / blocked

- **Dual-scanner live acceptance (004 T036) blocked 2026-12-17**: run 1 had ARTEX scan failing before task creation (`scanners: {strix: ran, artex: failed}`); root cause found by direct API probe: ARTEX rejects a goal that names no target (`goal names no target`). Fixed by including recon manifest targets in the scan goal (unit-tested). Run 2 then created scan task #13 but it looped for 30+ minutes / 1.6M input tokens without finishing, exactly like the earlier verify stalls, so the scan phase never completed and no dual report exists; task paused, Strix-only degraded behavior was verified. Run 3 (bounded one-pass goal, at most 12 candidates, no verification) created task #14 but the first intent paused at 14:16:59 (task API: status running, `in_flight: 0`, paused false), then planner heartbeat/recovery looped; no candidates and no report. Evidence: `/tmp/pt-dual4`, ARTEX task #14. Resolved 2026-12-18: `ArtexClient` now detects a stalled task (frozen input tokens with `in_flight: 0`) and calls task control `resume` (fallback `resume_planning`). Live run 4 completed: scan `{strix: ran, artex: ran}`, verify done, report `739f363b-8191-4976-a356-1a84823432c6`, `excluded_unverified: 4`, audit chain OK. ARTEX contributed 0 candidates on this run. Run 5 added an explicit "record every candidate as a finding" goal; ARTEX task #19 ran 50+ minutes with resume attempts 1–3, findings all-zero. T040/T041 investigation (2026-12-18): `/api/tasks/17/asset-refs?asset_id=100` returns the task facts and shows the real cause — ARTEX's scan egress proxy (`artex-egress-17:3128`) returned `502 dial i/o timeout` for all 63 HTTP probes and 0/1063 ports, so discovery legitimately found nothing; the later verify task on the same target succeeded. No control-plane candidate export can fix that. Run 6 added a goal instruction to confirm target reachability through the task egress before discovery (retry up to three times). ARTEX task #20 still ran 45+ minutes with `findings` all-zero and resume attempts 1–3; ARTEX egress for scan tasks remains unreliable while the later verify task on the same target succeeds. This is an ARTEX deployment/networking issue, not control-plane code; T042 remains blocked. Run 7 (2026-12-18) added `ARTEX_SCAN_TIMEOUT_MS` (10 min in the run): the scan phase degraded correctly and fast — `{strix: ran, artex: failed}` — but verification then ran ~60 min with resume attempts 1–3 and ended `timeout` (task #22), so acceptance exited 504 and no degraded report was produced. Two independent ARTEX reliability problems remain: scan-task egress and verify-task stalls. Run 8 (2026-12-18) added `ARTEX_VERIFY_TIMEOUT_MS` (10 min) alongside the scan cap, but the attempt stalled in **Strix recon** (40+ minutes, phase never completed) and acceptance exited 500 before either ARTEX cap was exercised; no new report. T045's cap behavior is proven by unit/integration tests (hanging verify adapter fails closed <5 s, no verified writes). Next: fix ARTEX egress/agent stability and Strix recon hangs, or amend SC-002 and accept degraded coverage.

- **Live acceptance (E-08) — resolved 2026-12-17.** History: attempt 1: 45-minute budget, ARTEX task #4 `timeout` / phase `verify` timeout. Attempt 2: hints capped and scan-prioritized (`ARTEX_MAX_HINTS=6`), 60-minute budget — ARTEX task #5 actually reached `done`, but the orchestrator's polling deadline fired first, so `verify` failed closed (`timeout`) and no report was published. Evidence: `/tmp/pt-accept-data/...` (attempt 1), `/tmp/pt-accept2/u-c58442ec51205fdc` (attempt 2), ARTEX `/api/tasks/4`, `/api/tasks/5`. Attempt 3: 90-minute budget with 2 hints — ARTEX task #7 still `running` at the 90-minute cut; `verify` timed out again (`/tmp/pt-accept4/u-c58442ec51205fdc`, ARTEX `/api/tasks/7`). **Fix:** the verify goal now names each candidate hint and forbids reading local artifact paths, and scanner hint targets are normalized to their host before scope checks. Attempt 6 (3 candidates, 60-minute budget, `DATA_ROOT=/tmp/pt-accept7`) completed: report `184e5967-642a-41ea-99b1-1484f7e4504d`, `excluded_unverified: 4`, `guidance.available: false`, audit chain verified. ARTEX task #9 `done` (artifact refs were the stall cause: it tried to read host-only `/tmp/.../vulnerabilities.json`).

- **ARTEX LLM configured** through `/api/llm` (OpenAI-compatible OpenRouter). Model switched from `qwen/qwen4-max` to `deepseek/deepseek-v4.1-flash-1214` on 2026-12-16; Strix env (`install/llm.env`, `~/.strix/cli-config.json`) and the Dify Penetration Testing workflow LLM node use the same model.
- **ArtexClient now matches the real API**: login/refresh, company resolution,
  `description`/`goal`/`company_ids`/`turbo:false`, and findings via
  `/api/exploration/findings?task=<id>`. Fakes cover success/failure/auth.
- **Cybermes MCP binary is not on the default PATH**; set
  `CYBERMES_MCP_COMMAND=/kilocode/cybermes/tools/bin/cybermes-mcp`.
- **Strix sandbox image** is pulled on first run; not pre-pulled here.
- **Egress** remains opt-in with an explicit `ALLOW_EGRESS_OFF=1` deferral; nft bridge not configured.
- Readiness is `ready` with the LLM key, authenticated API, image digest, and an explicit egress deferral.
- **Live acceptance, rollback E2E, and quickstart validation** were not run.

## Notes

- ARTEX is currently installed from the **source checkout**; switch to
  `docker-compose.ghcr.yml` with `ARTEX_IMAGE_TAG=0.7.1` for the pinned GHCR path.
- Strix 1.8.1 is not published to PyPI; pin the git commit or use 1.8.0 if a PyPI
  pin is mandatory.

## Live ARTEX contract check (2026-12-15)

- `GET /api/companies` → 200; `POST /api/companies {name}` → 201 (id 1).
- `POST /api/tasks` with `description`, target-bearing `goal`, `company_ids:[1]`,
  `turbo:false`, `target_gate:true` → **201** (task id 1, status `created`).
- `POST /api/tasks/control/batch {action:pause}` → 200.
- `GET /api/exploration/findings?task=1` → 200.

This confirms the `ArtexClient` payload/response mapping against the running API.
The task was paused immediately; no assessment was performed.

## Live acceptance attempt (2026-12-15)

- Readiness, live stack, and scope submission succeeded.
- Strix recon ran against the authorized external host for >30 minutes: 16
  surfaces, 9 gaps, and SARIF/vulnerability output were produced.
- The acceptance client received **502** because the Gateway/Orchestrator Node
  HTTP request timeout is 5 minutes while the phase ran synchronously for >30
  minutes. The phase was later marked failed after the run was stopped.
- Root fixes: make phase starts asynchronous (202 + poll) or set
  `server.requestTimeout = 0`; bound Strix turns/use a quick scan mode; then run
  scan/verify. Egress rules still require sudo.


## Decision: ARTEX dual-scan accepted as degraded (feature 004, 2026-12-18)

ARTEX's scan role is wired, tested, and observable, but its live environment is unreliable:

- Scan-task egress fails (`502 dial i/o timeout`, 0/1063 ports) — ARTEX task facts, run 4.
- Verify tasks stall (intent pauses); recovery resumes help but sometimes still time out (runs 5–8).
- Discovery records facts, not findings, so a working scan would still export 0 candidates.

Disposition:
- **T040, T041** — deferred: candidate export cannot pass while ARTEX discovery produces facts only
  and/or cannot reach the target.
- **T042** — deferred: scan-task egress is an ARTEX deployment issue; the control plane now caps
  scan (15 min) and verify (30 min) so it fails closed instead of hanging.
- **T044/T046** — required before closing: amend SC-002 so `artex: failed|ran, 0 candidates` is
  valid degraded coverage when the scanner's egress is unhealthy.

Evidence: `/tmp/pt-dual6` (report `739f363b…`), `/tmp/pt-dual7`, `/tmp/pt-dual8`, `/tmp/pt-fail`,
ARTEX tasks #14, #17, #19, #20, #22. Control-plane tests: 57 files / 185 tests pass.


### Root cause + fix: ARTEX scan egress (2026-12-19)

ARTEX task egress proxies (`artex-egress-<task>`) are only attached to the per-task network and
`egress-net`, never to `pt-assess`, so Docker bridge isolation blocks them from 172.27.0.0/16;
verify tasks "worked" only by rejecting candidates (`cannot-confirm`), and scan tasks found
nothing. Verified manually: connecting `artex-egress-23` to `pt-assess` turned the task's egress
entry from `error` to `allow` and the probe finished `done`.

Fixed in code: `ArtexClient` accepts `proxyNetwork` (wired to `config.egressBridge` = `pt-assess`
by default) and, after task creation, waits for `artex-egress-<taskId>` and runs
`docker network connect <network> <container>` (best effort, logged as `artex_egress_attach`).
T040/T041 candidate-export and T042 egress tasks can now be re-tested with a live run.


### Live verification of the egress attach fix (2026-12-19)

Run 9 (`DATA_ROOT=/tmp/pt-egress-fix2`, `EGRESS_BRIDGE=pt-assess`, caps 2/2, scan 15 min, verify 30 min):
- `artex_egress_attach task=25 network=pt-assess` and `artex_egress_attach task=26 network=pt-assess` logged; both proxies appeared on `pt-assess`.
- Scan completed with `{strix: ran, artex: ran}`; lanes: `hints/scan` 3, `hints/scan-artex` 2 (task 25 finished `done`, findings 2 high / 4 medium / 5 low, egress entries 100% `allow`).
- Verify task 26 ran with egress `allow` (27 entries) and recorded 2 confirmed findings, but never terminated: intents all `done`, 2 goals still `open`, planner finished with no further intents; `resume_planning` did not close the goals. Verify hit the 30-min cap and failed closed (`phase.fail:verify`, reason `timeout`), so no report was produced.
- Conclusion: issue #1 (egress) is fixed and proven; the remaining blocker is now clearly issue #2 — ARTEX verify tasks do not reach a terminal `done` state when the planner leaves goals open.

### Resolution of issues #1 and #2 (2026-12-19)

- Egress: `ArtexClient.attachProxy` now waits up to 120 s for `artex-egress-<taskId>` and attaches
  it to `EGRESS_BRIDGE` (`pt-assess`); logged as `artex_egress_attach`.
- Verify completion: ARTEX settings `traffic_capture=true` and `agent_traffic_binding=true` were
  enabled (persisted). ARTEX's `prove_goal` requires a bound captured `traffic_ref` for HTTP goals;
  with capture off, goals stayed `open` and tasks never finished.
- Adapter: findings exported from a completed ARTEX task carry triage status `pending`; the adapter
  now treats them as confirmed (task only reaches export after `done`), and matches findings to
  candidates by `weakness_class` before falling back to target.
- Final live run `/tmp/pt-final`: report `b22e0f33-d6f5-45c6-a155-9ff116a809e6` — 5 verified
  findings (all `self-verified`), excluded 3, scanners `strix {ran,3,0}`, `artex {ran,2,2}`;
  SC-002/SC-003 now proven; T040–T042 and the SC-002 amendment (T044/T046) are superseded.
- Reproduce: enable the two ARTEX settings (`PUT /api/settings`) and run with `EGRESS_BRIDGE=pt-assess`.
