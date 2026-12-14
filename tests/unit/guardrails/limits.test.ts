import { describe, expect, it } from 'vitest';
import { acquireRun, isRunning, rateLimit, releaseRun } from '@pt/guardrails';

describe('limits', () => {
  it('enforces the rate limit', () => {
    expect(rateLimit('u-limit-test', 1, 0).allow).toBe(true);
    expect(rateLimit('u-limit-test', 1, 1).allow).toBe(false);
  });

  it('allows one run at a time', () => {
    expect(acquireRun('u-lock-test')).toBe(true);
    expect(isRunning('u-lock-test')).toBe(true);
    expect(acquireRun('u-lock-test')).toBe(false);
    releaseRun('u-lock-test');
    expect(isRunning('u-lock-test')).toBe(false);
  });
});
