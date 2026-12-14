import type { Hint, VerifiedFinding } from '@pt/contracts';
import type { ReconAdapter, Result, ScanAdapter, VerifyAdapter } from './types.js';

export type FakeMode = 'ok' | 'timeout' | 'upstream_failed' | 'invalid_output' | 'partial';

export class FakeRecon implements ReconAdapter {
  constructor(private mode: FakeMode = 'ok', private hints: Hint[] = []) {}
  async recon(): Promise<Result<{ assetsManifestPath: string; outputHash: string; hints: Hint[] }>> {
    if (this.mode === 'timeout') return { ok: false, code: 'timeout', message: 'timeout' };
    if (this.mode === 'upstream_failed')
      return { ok: false, code: 'upstream_failed', message: 'upstream failed' };
    if (this.mode === 'invalid_output')
      return { ok: false, code: 'invalid_output', message: 'bad output' };
    return {
      ok: true,
      value: { assetsManifestPath: 'assets.json', outputHash: '0'.repeat(64), hints: this.hints }
    };
  }
}

export class FakeScan implements ScanAdapter {
  constructor(private mode: FakeMode = 'ok', private hints: Hint[] = []) {}
  async scan(): Promise<Result<{ outputHash: string; hints: Hint[] }>> {
    if (this.mode === 'timeout') return { ok: false, code: 'timeout', message: 'timeout' };
    if (this.mode === 'upstream_failed')
      return { ok: false, code: 'upstream_failed', message: 'upstream failed' };
    return { ok: true, value: { outputHash: '0'.repeat(64), hints: this.hints } };
  }
}

export class FakeVerify implements VerifyAdapter {
  constructor(private mode: FakeMode = 'ok', private findings: VerifiedFinding[] = []) {}
  async verify(): Promise<Result<{ outputHash: string; findings: VerifiedFinding[] }>> {
    if (this.mode === 'timeout') return { ok: false, code: 'timeout', message: 'timeout' };
    if (this.mode === 'upstream_failed')
      return { ok: false, code: 'upstream_failed', message: 'upstream failed' };
    return { ok: true, value: { outputHash: '0'.repeat(64), findings: this.findings } };
  }
}
