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
  strixCommand: string;
  strixLlm: string;
  strixApiKey: string;
  artexToken: string;
  egressBridge: string;
  llmHost: string;
  strixInstruction: string;
  strixScanMode: 'quick' | 'standard' | 'deep';
  strixMaxTurns: number;
  artexMaxHints: number;
  artexScanEnabled: boolean;
  artexScanMaxHints: number;
  artexScanTimeoutMs: number;
  artexVerifyTimeoutMs: number;
};

export type RoleName = 'cybermes' | 'strix' | 'artex';
export type RoleStatus = {
  name: RoleName;
  enabled: boolean;
  mandatory: boolean;
  write_lane: string;
};

export function roleStatus(config: OrchestratorConfig): RoleStatus[] {
  return [
    {
      name: 'cybermes',
      enabled: Boolean(config.cybermesCommand),
      mandatory: false,
      write_lane: 'hints/sop'
    },
    {
      name: 'strix',
      enabled: Boolean(config.strixCommand || config.strixUrl),
      mandatory: false,
      write_lane: 'hints/recon,hints/scan'
    },
    {
      name: 'artex',
      enabled: Boolean(config.artexUrl && config.artexToken),
      mandatory: true,
      write_lane: 'verified'
    }
  ];
}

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
    cybermesCommand: env.CYBERMES_MCP_COMMAND ?? '',
    strixCommand: env.STRIX_COMMAND ?? '',
    strixLlm: env.STRIX_LLM ?? '',
    strixApiKey: env.LLM_API_KEY ?? '',
    artexToken: env.ARTEX_TOKEN ?? '',
    egressBridge: env.EGRESS_BRIDGE ?? 'pt-assess',
    llmHost: env.LLM_HOST ?? '',
    strixInstruction: env.STRIX_INSTRUCTION ?? '',
    strixScanMode: (env.STRIX_SCAN_MODE as 'quick' | 'standard' | 'deep') ?? 'deep',
    strixMaxTurns: Number(env.STRIX_MAX_TURNS ?? 100),
    artexMaxHints: Number(env.ARTEX_MAX_HINTS ?? 12),
    artexScanEnabled: env.ARTEX_SCAN_ENABLED === '1' || env.ARTEX_SCAN_ENABLED === 'true',
    artexScanMaxHints: Number(env.ARTEX_SCAN_MAX_HINTS ?? 12),
    artexScanTimeoutMs: Number(env.ARTEX_SCAN_TIMEOUT_MS ?? 900000),
    artexVerifyTimeoutMs: Number(env.ARTEX_VERIFY_TIMEOUT_MS ?? 1800000)
  };
  if (env.NODE_ENV === 'production') {
    if (config.approvalKey === DEV_APPROVAL || config.internalKey === DEV_INTERNAL) {
      throw new Error('Development secrets are not allowed in production; set APPROVAL_SIGNING_KEY and INTERNAL_HMAC_KEY');
    }
  }
  return config;
}
