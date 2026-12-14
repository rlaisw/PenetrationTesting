# Pilot Runbook

## 1. Prepare

1. Set `config/.env` from `config/.env.example` (session, approval, internal keys).
2. `npm ci && npm run build:contracts && npm run dev`.
3. Confirm `http://localhost:3000` loads and `http://localhost:3002/health` is `{ok:true}`.
4. `scripts/dev/bootstrap-data.sh`.

## 2. Create the two pilot users

- In fake mode: sign in as Alice and Bob from the login page.
- In Entra mode: ensure both accounts have access to the app registration.

## 3. Run the pilot loop (per user)

1. Submit a scope (targets inside the test environment); approval is automatic.
2. Run recon, review the discovered surface.
3. Run scan; scanning is limited to recon assets.
4. Verify; only verified findings may reach the report.
5. Build the report; confirm the remediation draft is labeled.
6. Request a retest; confirm a new 1-hour approval and a separate report record.

Cross-check the other user cannot fetch your report (403/404) and that every
denial appears in `data/<slug>/audit/audit.jsonl`.

## 4. Revocation

1. Add the subject or slug to `config/revoked-users.json`.
2. Restart the gateway.
3. Confirm every route returns 403 for that user and the denial is audited in
   `data/_system/audit.jsonl`.

## 5. Backup / restore (audit)

Run `scripts/dev/drills.sh`: it backs up every audit chain, verifies it, restores
it, and prints the revocation drill reminder. Never edit audit files by hand.

## 6. Add an approved assessment service

1. Implement the adapter from `contracts/package-interface.md`.
2. Add its URL to the orchestrator configuration.
3. Mount only its lane directory in the container; no shared writable mounts.
4. Add contract tests with the fake adapter and one integration test.

## 7. Secrets rotation

Rotate `APPROVAL_SIGNING_KEY` (invalidates existing approvals),
`INTERNAL_HMAC_KEY` (restart both services), `SESSION_SECRET` (logs users out),
and `DIFY_API_KEY` (Dify app → API Access). Never place secrets in `data/`.
