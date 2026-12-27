import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const pkg = (n: string) => resolve(import.meta.dirname, `packages/${n}/src/index.ts`);

export default defineConfig({
  resolve: {
    alias: Object.fromEntries(
      ['shared', 'orchestrator', 'agents', 'ai-gateway', 'tools', 'storage'].map((n) => [
        `@astro/${n}`,
        pkg(n),
      ]),
    ),
  },
  test: { include: ['packages/**/*.test.ts', 'apps/**/src/**/*.test.ts'], maxWorkers: 4 },
});
