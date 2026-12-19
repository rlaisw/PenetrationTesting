import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildReadiness, validate } from '@pt/install';

describe('install contracts', () => {
  it('accepts a valid readiness report and rejects a bad verdict', () => {
    const report = buildReadiness([
      { component: 'artex', check: 'reachability', status: 'pass', detail: 'ok' }
    ]);
    expect(validate('readiness', report)).toEqual({ ok: true });
    expect(validate('readiness', { ...report, verdict: 'maybe' }).ok).toBe(false);
  });

  it('validates an egress plan', () => {
    expect(
      validate('egress', {
        bridge: 'pt-assess',
        allowed_targets: ['192.0.2.10'],
        llm_host: 'api.example.test',
        cleanup: 'pending'
      })
    ).toEqual({ ok: true });
  });

  it('keeps package schemas identical to the spec contracts', () => {
    const specs = path.resolve('specs/002-install-assessment-packages/contracts');
    const pkg = path.resolve('packages/install/schemas');
    for (const file of fs.readdirSync(pkg)) {
      expect(fs.readFileSync(path.join(pkg, file), 'utf8')).toBe(
        fs.readFileSync(path.join(specs, file), 'utf8')
      );
    }
  });
});
