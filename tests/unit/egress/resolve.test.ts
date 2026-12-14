import { describe, expect, it } from 'vitest';
import { resolveTargetIps } from '../../../apps/orchestrator/src/runtime/egress.js';

describe('egress target resolution', () => {
  it('accepts IPs and CIDRs without DNS', async () => {
    await expect(resolveTargetIps(['192.0.2.10', '10.0.0.0/24'])).resolves.toEqual([
      '192.0.2.10',
      '10.0.0.0/24'
    ]);
  });

  it('rejects wildcard and empty target sets', async () => {
    await expect(resolveTargetIps(['*.example.test'])).rejects.toThrow();
    await expect(resolveTargetIps([])).rejects.toThrow();
  });
});
