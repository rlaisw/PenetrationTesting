import { describe, expect, it } from 'vitest';
import { buildEgressPlan } from '@pt/egress';

describe('egress rules', () => {
  it('generates allow/deny rules for approved IPs only', () => {
    const plan = buildEgressPlan({ allowedIps: ['203.0.113.10', '198.51.100.0'] });
    const text = plan.apply.join('\n');
    expect(text).toContain('203.0.113.10');
    expect(text).toContain('198.51.100.0');
    expect(text).toContain('reject');
    expect(plan.cleanup.length).toBeGreaterThan(0);
  });

  it('allows the configured LLM host set', () => {
    const plan = buildEgressPlan({
      allowedIps: ['203.0.113.10'],
      allowedLlmIps: ['198.51.100.20']
    });
    expect(plan.apply.join('\n')).toContain('198.51.100.20');
  });

  it('rejects invalid or empty lists', () => {
    expect(() => buildEgressPlan({ allowedIps: [] })).toThrow();
    expect(() => buildEgressPlan({ allowedIps: ['*.example.test'] })).toThrow();
    expect(() => buildEgressPlan({ allowedIps: ['not-an-ip'] })).toThrow();
  });
});
