import type { Hint, VerifiedFinding } from '@pt/contracts';

export type CallContext = {
  slug: string;
  scopeHash: string;
  correlationId: string;
  outDir: string;
  timeoutMs: number;
};

export type Ok<T> = { ok: true; value: T };
export type Err = {
  ok: false;
  code:
    | 'timeout'
    | 'upstream_failed'
    | 'invalid_output'
    | 'out_of_scope'
    | 'write_denied'
    | 'cancelled'
    | 'auth_failed'
    | 'transport_error'
    | 'bad_response'
    | 'not_ready'
    | 'tool_not_allowed'
    | 'guidance_unavailable';
  message: string;
};
export type Result<T> = Ok<T> | Err;

export interface ReconAdapter {
  recon(ctx: CallContext & { targets: string[] }): Promise<Result<{ assetsManifestPath: string; outputHash: string; hints: Hint[] }>>;
}

export interface ScanAdapter {
  scan(ctx: CallContext & { assetsManifestPath: string }): Promise<Result<{ outputHash: string; hints: Hint[] }>>;
}

export interface SopAdapter {
  sop(ctx: CallContext & { topic: string }): Promise<Result<{ outputHash: string; hints: Hint[] }>>;
}

export interface VerifyAdapter {
  verify(ctx: CallContext & { hints: Hint[] }): Promise<Result<{ outputHash: string; findings: VerifiedFinding[] }>>;
}
