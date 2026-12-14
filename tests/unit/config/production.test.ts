import { describe, expect, it } from 'vitest';
import { loadConfig as gatewayConfig } from '../../../apps/gateway/src/config.js';
import { loadConfig as orchestratorConfig } from '../../../apps/orchestrator/src/config.js';

describe('production configuration guards', () => {
  it('refuses fake auth in production', () => {
    expect(() =>
      gatewayConfig({
        NODE_ENV: 'production',
        AUTH_MODE: 'fake',
        SESSION_SECRET: 's'.repeat(32),
        APPROVAL_SIGNING_KEY: 'a'.repeat(32),
        INTERNAL_HMAC_KEY: 'i'.repeat(32)
      })
    ).toThrow(/fake/i);
  });

  it('refuses development secrets in production', () => {
    expect(() =>
      gatewayConfig({
        NODE_ENV: 'production',
        AUTH_MODE: 'entra',
        ENTRA_TENANT_ID: 'tenant',
        ENTRA_CLIENT_ID: 'client',
        ENTRA_CLIENT_SECRET: 'secret'
      })
    ).toThrow(/secrets/i);
    expect(() =>
      orchestratorConfig({
        NODE_ENV: 'production',
        APPROVAL_SIGNING_KEY: 'a'.repeat(32)
      })
    ).toThrow(/secrets/i);
  });

  it('allows production with real auth and secrets', () => {
    const config = gatewayConfig({
      NODE_ENV: 'production',
      AUTH_MODE: 'entra',
      ENTRA_TENANT_ID: 'tenant',
      ENTRA_CLIENT_ID: 'client',
      ENTRA_CLIENT_SECRET: 'secret',
      SESSION_SECRET: 's'.repeat(32),
      APPROVAL_SIGNING_KEY: 'a'.repeat(32),
      INTERNAL_HMAC_KEY: 'i'.repeat(32)
    });
    expect(config.authMode).toBe('entra');
    const orchestrator = orchestratorConfig({
      NODE_ENV: 'production',
      APPROVAL_SIGNING_KEY: 'a'.repeat(32),
      INTERNAL_HMAC_KEY: 'i'.repeat(32)
    });
    expect(orchestrator.internalKey).toHaveLength(32);
  });
});
