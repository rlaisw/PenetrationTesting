export type InstallErrorCode =
  | 'missing_artifact'
  | 'unpinned_artifact'
  | 'checksum_mismatch'
  | 'docker_unavailable'
  | 'transport_error'
  | 'auth_error'
  | 'package_failed'
  | 'package_timeout'
  | 'invalid_output'
  | 'policy_denied'
  | 'readiness_blocked';

export type InstallError = {
  code: InstallErrorCode;
  category: 'install' | 'transport' | 'package' | 'policy';
  message: string;
};

const category: Record<InstallErrorCode, InstallError['category']> = {
  missing_artifact: 'install',
  unpinned_artifact: 'install',
  checksum_mismatch: 'install',
  docker_unavailable: 'install',
  transport_error: 'transport',
  auth_error: 'transport',
  package_failed: 'package',
  package_timeout: 'package',
  invalid_output: 'package',
  policy_denied: 'policy',
  readiness_blocked: 'policy'
};

export function installError(code: InstallErrorCode, message: string): InstallError {
  return { code, category: category[code], message };
}

export function assertNoSecrets(message: string): string {
  return message.replace(/(token|key|password)=[^\s&]+/gi, '$1=<redacted>');
}
