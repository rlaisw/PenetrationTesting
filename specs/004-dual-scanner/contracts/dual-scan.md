# Contract — Dual Scan

All calls carry the gateway-signed context; slug is server-derived. The scan approval covers every
enabled scanner for that run (one `scan` approval, per-scanner audit entries).

## 1. Scan phase

`POST /strix/scan` (existing route, now dual)

```json
{ "scope_hash": "<sha256>" }
```

- Requires: active scope matching the hash, the `scan` approval, completed recon on the same hash,
  one run per slug.
- Runs each enabled scanner concurrently against the recon manifest, each in its own isolated
  context, read-only and scope-bound.
- Writes: Strix candidates to `hints/scan/`, ARTEX candidates to `hints/scan-artex/`.
- `202 { "hints": <merged_count>, "scanners": { "strix": "ran|failed|disabled", "artex": "..." } }`
- If **both** scanners fail: `502 assessment_failed`, phase `failed`, no verify.
- If one fails: success with that scanner `failed`; the other's candidates proceed.

Audit (before each action): `scan.start:strix`, `scan.start:artex`, `scan.merge`, each with the
run correlation ID; scanner failures audited with the adapter code.

## 2. Candidate shape (additive)

```json
{
  "hint_id": "<uuid>",
  "phase": "scan",
  "target": "172.27.0.11",
  "title": "SQL injection in login",
  "detail": "...",
  "source_package": "strix-scan",
  "weakness_class": "CWE-89",
  "sources": ["strix-scan", "artex-scan"]
}
```

`weakness_class` and `sources` are optional in the schema; producers SHOULD set them on scan
candidates. `sources` on a stored candidate may be absent; the merge output carries the union.

## 3. Merge

- Key: `lower(target) + "|" + lower(endpoint) + "|" + weakness_class` (CWE when present, else a
  normalized label; absent class uses a stable `unknown` bucket only when endpoint also matches).
- First body wins; all sources unioned; order deterministic (artex-scan, then strix by id).
- Cap at `ARTEX_MAX_HINTS`; overflow is excluded and counted (`excluded_unverified`).

## 4. Verify

`POST /artex/verify` (unchanged shape) consumes the merged candidates instead of raw lane hints.
Result rules unchanged: `still-reproducible` or `cannot-confirm`; verification failure fails the run
closed. Each verified finding carries `verification_mode`:

| Sources on candidate | `verification_mode` |
|---|---|
| ARTEX only | `self-verified` |
| Strix only, or both | `independent` |

## 5. Report manifest (additive)

```json
{
  "excluded_unverified": 2,
  "guidance": { "available": false },
  "scanners": {
    "strix": { "status": "ran", "candidates": 5, "confirmed": 1 },
    "artex": { "status": "failed", "candidates": 0, "confirmed": 0 }
  }
}
```

`scanners` is optional in the schema (old manifests stay valid); new reports always populate it.

## 6. Error taxonomy additions

| Code | Where | Meaning |
|---|---|---|
| `scan_failed:strix` / `scan_failed:artex` | audit reason | one scanner failed, run continues |
| `merge_capped` | audit reason + report count | candidates exceeded the verification cap |
| `out_of_scope` | audit reason | candidate rejected before write |
| existing `auth_failed`, `transport_error`, `bad_response`, `timeout` | scanner or verifier | unchanged mapping |

Both-scanner failure uses `assessment_failed` and blocks the run.

## 7. Non-goals

No change to approvals, egress allowlist, verification rules, report filtering, or the assistant
app. ARTEX scan is read-only; no exploit execution is authorized by this contract.
