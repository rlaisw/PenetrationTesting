export type OrchestratorConfig = {
  dataRoot: string;
  internalKey: string;
  approvalKey: string;
  strixUrl: string;
  artexUrl: string;
  rateLimitPerMin: number;
  runTimeoutMs: number;
  egressMode: 'off' | 'nft';
  fakeAdapters: boolean;
  cybermesCommand: string;
};

const DEV_APPROVAL = 'dev-approval-key-change-me';
const DEV_INTERNAL = 'dev-internal-key-change-me';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): OrchestratorConfig {
  const config: OrchestratorConfig = {
    dataRoot: env.DATA_ROOT ?? './data',
    internalKey: env.INTERNAL_HMAC_KEY ?? 'dev-internal-key-change-me',
    approvalKey: env.APPROVAL_SIGNING_KEY ?? 'dev-approval-key-change-me',
    strixUrl: env.STRIX_URL ?? '',
    artexUrl: env.ARTEX_URL ?? '',
    rateLimitPerMin: Number(env.RATE_LIMIT_PER_MIN ?? 30),
    runTimeoutMs: Number(env.RUN_TIMEOUT_MS ?? 900000),
    egressMode: (env.EGRESS_MODE as 'off' | 'nft') ?? 'off',
    fakeAdapters: env.FAKE_ADAPTERS === '1',
    cybermesCommand: env.CYBERMES_MCP_COMMAND ?? ''
  };
  if (env.NODE_ENV === 'production') {
    if (config.approvalKey === DEV_APPROVAL || config.internalKey === DEV_INTERNAL) {
      throw new Error('Development secrets are not allowed in production; set APPROVAL_SIGNING_KEY and INTERNAL_HMAC_KEY');
    }
  }
  return config;
}
