import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@pt/contracts': r('./packages/contracts/src/index.ts'),
      '@pt/store': r('./packages/store/src/index.ts'),
      '@pt/guardrails': r('./packages/guardrails/src/index.ts'),
      '@pt/services': r('./packages/services/src/index.ts'),
      '@pt/egress': r('./packages/egress/src/index.ts'),
      '@pt/install': r('./packages/install/src/index.ts')
    }
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 15000,
    hookTimeout: 15000,
    pool: 'forks'
  }
});
