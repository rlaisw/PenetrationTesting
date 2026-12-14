import { randomUUID } from 'node:crypto';
import type { Hint, VerifiedFinding } from '@pt/contracts';
import { sha256, signAssertion } from '@pt/contracts';
import { ensureWorkspace } from '@pt/store';
import { deriveSlug } from '../../apps/gateway/src/auth/slug.js';
import { submitScope, type SubmitScopeInput } from '../../apps/gateway/src/scopes/service.js';
import { loadConfig as loadOrchestratorConfig } from '../../apps/orchestrator/src/config.js';
import { validScope } from './harness.js';

export const subject = 'alice@example.test';
export const slug = deriveSlug('fake-tenant', subject);
export const internalKey = 'test-internal-key';
export const approvalKey = 'test-approval-key';

export function orchestratorConfig(dataRoot: string) {
  return {
    ...loadOrchestratorConfig({}),
    dataRoot,
    internalKey,
    approvalKey
  };
}

export function seedApprovedScope(dataRoot: string, input: SubmitScopeInput = validScope as unknown as SubmitScopeInput) {
  ensureWorkspace(dataRoot, slug);
  return submitScope({
    dataRoot,
    slug,
    subject,
    input,
    approvalKey
  });
}

export function signedBody(path: string, body: unknown) {
  const assertion = signAssertion(internalKey, {
    slug,
    subject,
    correlation_id: randomUUID(),
    method: 'POST',
    path,
    body_sha256: sha256(body),
    exp: Math.floor(Date.now() / 1000) + 60
  });
  return JSON.stringify(assertion);
}

export function makeHint(
  phase: Hint['phase'],
  source: Hint['source_package'],
  scopeHash: string
): Hint {
  return {
    hint_id: randomUUID(),
    phase,
    slug,
    scope_hash: scopeHash,
    target: 'example.test',
    source_package: source,
    title: 'test hint',
    evidence_ref: 'evidence.json',
    detail: {},
    created_at: new Date().toISOString()
  };
}

export function makeFinding(scopeHash: string): VerifiedFinding {
  return {
    finding_id: randomUUID(),
    slug,
    scope_hash: scopeHash,
    hint_ids: [randomUUID()],
    title: 'Verified issue',
    description: 'Confirmed issue',
    severity: 'high',
    target: 'example.test',
    endpoint: '/',
    evidence_ref: 'evidence.json',
    verified_at: new Date().toISOString(),
    verifier: 'artex-test',
    retest_status: null
  };
}
