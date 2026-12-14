import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validate } from '@pt/contracts';
import { validScope } from '../../fixtures/harness.js';

const base = {
  scope_id: '6f1c9d1e-0000-4000-8000-000000000001',
  version: 1,
  slug: 'u-0123456789abcdef',
  ...validScope,
  created_by: 'alice@example.test',
  created_at: new Date().toISOString(),
  scope_hash: 'a'.repeat(64)
};

describe('contract schemas', () => {
  it('accepts a valid scope', () => {
    expect(validate('scope', base)).toEqual({ ok: true });
  });

  it('rejects a scope without targets', () => {
    const result = validate('scope', { ...base, targets: [] });
    expect(result.ok).toBe(false);
  });

  it('rejects extra fields', () => {
    const result = validate('scope', { ...base, injected: true });
    expect(result.ok).toBe(false);
  });

  it('accepts SOP phase in audit entries and rejects unknown phases', () => {
    const entry = {
      seq: 1,
      prev_hash: '0'.repeat(64),
      entry_hash: 'a'.repeat(64),
      correlation_id: '11111111-1111-4111-8111-111111111111',
      timestamp: new Date().toISOString(),
      slug: 'u-0123456789abcdef',
      actor: 'system',
      action: 'sop.start',
      phase: 'sop',
      input_hash: null,
      decision: 'allow',
      reason: ''
    };
    expect(validate('auditEntry', entry)).toEqual({ ok: true });
    expect(validate('auditEntry', { ...entry, phase: 'unknown' }).ok).toBe(false);
  });

  it('keeps package schemas identical to the frozen spec contracts', () => {
    const specs = path.resolve('specs/001-ai-pentest-control-plane/contracts');
    const pkg = path.resolve('packages/contracts/schemas');
    for (const file of fs.readdirSync(pkg)) {
      expect(fs.readFileSync(path.join(pkg, file), 'utf8')).toBe(
        fs.readFileSync(path.join(specs, file), 'utf8')
      );
    }
  });
});
