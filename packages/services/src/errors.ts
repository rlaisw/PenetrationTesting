export type AdapterErrorCode =
  | 'package_failed'
  | 'package_timeout'
  | 'invalid_output'
  | 'policy_denied'
  | 'auth_failed'
  | 'transport_error'
  | 'bad_response'
  | 'not_ready'
  | 'tool_not_allowed'
  | 'guidance_unavailable';

const PASSTHROUGH: ReadonlySet<string> = new Set([
  'auth_failed',
  'transport_error',
  'bad_response',
  'not_ready',
  'tool_not_allowed',
  'guidance_unavailable'
]);

export function mapAdapterError(code: string): AdapterErrorCode {
  if (code === 'timeout') return 'package_timeout';
  if (code === 'invalid_output') return 'invalid_output';
  if (code === 'out_of_scope') return 'policy_denied';
  if (code === 'write_denied') return 'policy_denied';
  if (PASSTHROUGH.has(code)) return code as AdapterErrorCode;
  return 'package_failed';
}
