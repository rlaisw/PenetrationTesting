import { describe, expect, it } from 'vitest';
import { mapAdapterError } from '@pt/services';
import { loadConfig, roleStatus } from '../../../apps/orchestrator/src/config.js';

describe('role status', () => {
  it('marks ARTEX mandatory and Cybermes advisory with their write lanes', () => {
    const roles = roleStatus(loadConfig({ ARTEX_URL: 'http://127.0.0.1:8787', ARTEX_TOKEN: 't', CYBERMES_MCP_COMMAND: '/bin/x' }));
    const byName = Object.fromEntries(roles.map((role) => [role.name, role]));
    expect(byName.artex).toMatchObject({ enabled: true, mandatory: true, write_lane: 'verified' });
    expect(byName.cybermes).toMatchObject({ enabled: true, mandatory: false, write_lane: 'hints/sop' });
    expect(byName.strix.write_lane).toContain('hints/recon');
  });

  it('disables ARTEX without both url and token', () => {
    const roles = roleStatus(loadConfig({ ARTEX_URL: 'http://127.0.0.1:8787' }));
    expect(roles.find((role) => role.name === 'artex')?.enabled).toBe(false);
  });

  it('keeps the new adapter codes in the taxonomy', () => {
    for (const code of ['auth_failed', 'transport_error', 'bad_response', 'not_ready', 'tool_not_allowed', 'guidance_unavailable'] as const) {
      expect(mapAdapterError(code)).toBe(code);
    }
  });
});
