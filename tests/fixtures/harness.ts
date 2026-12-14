import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, type GatewayConfig } from '../../apps/gateway/src/config.js';

export function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pt-'));
}

export function testConfig(dataRoot: string): GatewayConfig {
  return {
    ...loadConfig({}),
    dataRoot,
    sessionSecret: 'test-session-secret',
    approvalKey: 'test-approval-key',
    internalKey: 'test-internal-key',
    authMode: 'fake',
    difyMode: 'stub',
    orchestratorUrl: 'http://127.0.0.1:1'
  };
}

export const validScope = {
  targets: ['example.test'],
  exclusions: [],
  assessment_types: ['web'],
  allowed_phases: ['recon', 'scan'],
  window: {
    start: new Date(Date.now() - 60_000).toISOString(),
    end: new Date(Date.now() + 86_400_000).toISOString()
  }
};
