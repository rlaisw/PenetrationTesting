# Test Plan: Install Assessment Packages

**Feature**: `specs/002-install-assessment-packages`
**Date**: 2026-12-15

## Objectives

Prove the pinned packages install reproducibly, report readiness truthfully, run the
real transports, enforce isolation/egress, produce verified-only output, and roll
back without data loss.

## Layers

| Layer | Tool | Scope |
|---|---|---|
| Unit | Vitest | manifest/checksum, readiness probes, Strix output parser, MCP allowlist, egress planner, error mapping |
| Contract | Vitest + ajv | manifest, readiness, egress schemas; ARTEX client request/response shapes |
| Integration | Vitest | fake MCP stdio child, fake `strix` executable, fake ARTEX HTTP server, installer dry-run |
| E2E | Playwright + shell | install→readiness→acceptance on the lab target; rollback; isolation scan |
| Live smoke | manual/script | one real run, gated by `LIVE_PACKAGES=1` |

## Unit tests

| Module | Happy | Error |
|---|---|---|
| `packages/install/manifest` | 3 pinned components validate | missing pin; floating tag; checksum mismatch/digest missing for ARTEX |
| `packages/install/readiness` | all checks pass → ready | any fail → blocked + reasons; skip semantics |
| `CliStrix` parser | `vulnerabilities.json` → hints with scope targets | malformed JSON; non-zero exit; partial file; empty run dir |
| `McpCybermes` | handshake + tools/list + allowlisted call | handshake timeout; forbidden tool; malformed result; child crash |
| `ArtexClient` | auth, create/poll task, export findings | 401 then refresh; 401 again; 409; 5xx; timeout; cancelled task |
| `egress` | resolved IPs + CIDR + LLM host | wildcard; unresolved host; empty; cleanup failure |
| error mapping | taxonomy per failure | no secret/path leakage |

## Contract tests

- Manifest/readiness/egress documents validate and reject mutations.
- ARTEX client emits the pinned task payload, `turbo: false`, and one company/slug.
- Strix CLI args equal the pinned contract (`-n`, targets, scan mode).
- MCP tool allowlist rejects exec/network/report tools.

## Integration tests

1. Readiness with all fakes → ready; flip each probe to fail → blocked with reason.
2. Installer dry-run writes the manifest and exact commands, no host changes.
3. Orchestrator with `CliStrix` fake writes only its phase lane; scan uses recon assets.
4. Cybermes fake MCP writes only `hints/sop`; forbidden tool blocks the run.
5. ARTEX fake task success exports verified only; failed task exports nothing.
6. Egress apply/cleanup with stubbed nft; verify allowed/denied sets.
7. Rollback preserves volumes; `--purge-volumes` removes them.

## End-to-end tests

| ID | Journey | Expected |
|---|---|---|
| E2E-I1 | Installer dry-run on a clean path | manifest + readiness plan, zero host changes |
| E2E-I2 | Live install (gated) → readiness | all pass, health OK, loopback-only |
| E2E-A1 | Lab target recon → scan → verify → report | ≥1 verified finding, 0 unverified, audit OK |
| E2E-A2 | Out-of-scope / wildcard attempt | refused + audited |
| E2E-A3 | Non-loopback ARTEX scan + Cybermes traffic watch | no reachable ports, no Cybermes egress |
| E2E-R1 | Retest | new report, original hashes unchanged |
| E2E-RB | Rollback | containers/ports stopped, volumes/artifacts preserved |

## Error-handling matrix

| Condition | Phase result | Audit | Side effects |
|---|---|---|---|
| Missing/unpinned artifact | install blocked | install.deny | none |
| Checksum/digest mismatch | install blocked | install.deny | artifacts not used |
| Docker/buildx unavailable | readiness blocked | readiness.fail | none |
| Strix non-zero exit | phase failed | phase.fail | hints quarantined |
| Strix timeout | phase failed | phase.fail | sandbox killed, egress cleaned |
| MCP handshake/tool error | sop failed | phase.fail | no hints |
| ARTEX 401 after refresh | phase failed | phase.fail | no export |
| ARTEX 409/5xx/timeout | phase failed | phase.fail | no export |
| Malformed package output | phase failed | phase.fail | nothing promoted |
| Egress apply failure | run refused | phase.deny | no package call |
| Loopback binding violation | readiness blocked | readiness.fail | live mode off |
| Rollback purge without flag | refused | rollback.deny | volumes kept |

## Exit criteria

- All unit/contract/integration tests green; schema and parser fixtures pinned.
- Gated live install reaches `ready`; acceptance E2E-A1..A3 pass.
- Audit chain verifies after acceptance and retest.
- Rollback leaves no package listeners; volumes preserved.
