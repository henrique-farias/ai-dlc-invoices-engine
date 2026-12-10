import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Testes de integração (P13, LC-29): só `*.integration.test.ts`, com PostgreSQL 17 no
 * Testcontainers. Fora do `pnpm test` e do workflow de pull request. Exige Docker.
 */
export default defineConfig({
  test: {
    include: ['src/**/*.integration.test.ts'],
    setupFiles: [fileURLToPath(new URL('../../vitest.setup.ts', import.meta.url))],
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
