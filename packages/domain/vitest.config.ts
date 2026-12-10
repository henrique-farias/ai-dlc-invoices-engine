import { DEFAULT_LINE_THRESHOLD, definePackageConfig } from '../../vitest.shared';

export default definePackageConfig({
  coverageThreshold: DEFAULT_LINE_THRESHOLD,
  coverageInclude: ['src/**/*.ts', 'scripts/**/*.ts'],
  // Geradores de teste (PBT-07) e o ponto de entrada do comando ficam fora da medição.
  coverageExclude: ['src/shared/testing/**', 'scripts/migrate.ts'],
});
