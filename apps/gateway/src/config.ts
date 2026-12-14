export type GatewayConfig = {
  authMode: 'fake' | 'entra';
  dataRoot: string;
  sessionSecret: string;
  approvalKey: string;
  internalKey: string;
  orchestratorUrl: string;
  rateLimitPerMin: number;
  difyMode: 'stub' | 'live';
  difyBaseUrl: string;
  difyAppId: string;
  difyApiKey: string;
  entraTenantId: string;
  entraClientId: string;
  entraClientSecret: string;
  entraRedirectUri: string;
};

const DEV_SESSION = 'dev-session-secret-change-me';
const DEV_APPROVAL = 'dev-approval-key-change-me';
const DEV_INTERNAL = 'dev-internal-key-change-me';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const config: GatewayConfig = {
    authMode: (env.AUTH_MODE as 'fake' | 'entra') ?? 'fake',
    dataRoot: env.DATA_ROOT ?? './data',
    sessionSecret: env.SESSION_SECRET ?? 'dev-session-secret-change-me',
    approvalKey: env.APPROVAL_SIGNING_KEY ?? 'dev-approval-key-change-me',
    internalKey: env.INTERNAL_HMAC_KEY ?? 'dev-internal-key-change-me',
    orchestratorUrl: env.ORCHESTRATOR_URL ?? 'http://localhost:3001',
    rateLimitPerMin: Number(env.RATE_LIMIT_PER_MIN ?? 30),
    difyMode: (env.DIFY_MODE as 'stub' | 'live') ?? 'stub',
    difyBaseUrl: env.DIFY_BASE_URL ?? 'http://localhost',
    difyAppId: env.DIFY_APP_ID ?? 'e46067e2-a05a-434d-a499-9142cf360790',
    difyApiKey: env.DIFY_API_KEY ?? '',
    entraTenantId: env.ENTRA_TENANT_ID ?? '',
    entraClientId: env.ENTRA_CLIENT_ID ?? '',
    entraClientSecret: env.ENTRA_CLIENT_SECRET ?? '',
    entraRedirectUri: env.ENTRA_REDIRECT_URI ?? 'http://localhost:3002/auth/callback'
  };
  if (env.NODE_ENV === 'production') {
    if (config.authMode === 'fake') {
      throw new Error('AUTH_MODE=fake is not allowed in production');
    }
    if (
      config.sessionSecret === DEV_SESSION ||
      config.approvalKey === DEV_APPROVAL ||
      config.internalKey === DEV_INTERNAL
    ) {
      throw new Error('Development secrets are not allowed in production; set SESSION_SECRET, APPROVAL_SIGNING_KEY and INTERNAL_HMAC_KEY');
    }
    if (!config.entraTenantId || !config.entraClientId || !config.entraClientSecret) {
      throw new Error('Entra ID configuration is required in production');
    }
  }
  return config;
}
