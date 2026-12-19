import { isIP } from 'node:net';

export type EgressPlan = { apply: string[]; cleanup: string[] };

export function buildEgressPlan(input: {
  table?: string;
  chain?: string;
  interfaceName?: string;
  allowedIps: string[];
  allowedLlmIps?: string[];
}): EgressPlan {
  const table = input.table ?? 'inet';
  const chain = input.chain ?? 'pt_egress';
  const iface = input.interfaceName ?? 'pt-assess';
  const ips: string[] = [];
  for (const raw of input.allowedIps) {
    const [base, bits] = raw.split('/');
    const validCidr = bits !== undefined && isIP(base) === 4 && Number(bits) >= 0 && Number(bits) <= 32;
    if (raw.includes('*') || (isIP(base) === 0 && !validCidr) || (bits !== undefined && !validCidr)) {
      throw new Error(`invalid egress IP: ${raw}`);
    }
    ips.push(raw);
  }
  if (ips.length === 0) throw new Error('egress needs at least one allowed IP');
  const llm = (input.allowedLlmIps ?? []).filter((raw) => isIP(raw) !== 0);
  const set = `{ ${ips.join(', ')} }`;
  const llmSet = llm.length ? `{ ${llm.join(', ')} }` : '';
  return {
    apply: [
      `nft add table ${table} filter`,
      `nft 'add chain ${table} filter ${chain} { type filter hook output priority 0; }'`,
      `nft flush chain ${table} filter ${chain}`,
      `nft add rule ${table} filter ${chain} iifname "${iface}" ip daddr ${set} accept`,
      ...(llmSet ? [`nft add rule ${table} filter ${chain} iifname "${iface}" ip daddr ${llmSet} accept`] : []),
      `nft add rule ${table} filter ${chain} iifname "${iface}" reject`
    ],
    cleanup: [`nft flush chain ${table} filter ${chain}`]
  };
}

export function resolveScopeIps(_hosts: string[]): string[] {
  throw new Error('DNS resolution is performed at run time by the orchestrator');
}
