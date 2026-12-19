export type PreflightInput = {
  nodeEnv: string;
  authMode: string;
  livePackages: boolean;
  secretNames: string[];
  env: NodeJS.ProcessEnv;
};

export function packagePreflight(input: PreflightInput): string[] {
  const errors: string[] = [];
  if (!input.livePackages) return errors;
  if (input.nodeEnv === 'production' && input.authMode === 'fake') {
    errors.push('fake auth is not allowed in production live mode');
  }
  for (const name of input.secretNames) {
    if (!input.env[name]) errors.push(`missing secret ${name}`);
  }
  if (!input.env.CYBERMES_MCP_COMMAND) errors.push('missing CYBERMES_MCP_COMMAND');
  if (!input.env.STRIX_COMMAND) errors.push('missing STRIX_COMMAND');
  if (!input.env.ARTEX_URL) errors.push('missing ARTEX_URL');
  return errors;
}
