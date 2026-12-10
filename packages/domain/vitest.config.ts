import { DEFAULT_LINE_THRESHOLD, definePackageConfig } from '../../vitest.shared';

export default definePackageConfig({
  coverageThreshold: DEFAULT_LINE_THRESHOLD,
  // Regras de ciclo: 100% de linhas e de ramos (RNF-TST-01, NFR-DMB-15).
  coverageThresholdsByGlob: { 'src/cycles/**': { lines: 100, branches: 100 } },
  coverageInclude: ['src/**/*.ts', 'scripts/**/*.ts'],
  // Geradores e dublês de teste (PBT-07, P14) e o ponto de entrada do comando ficam fora da medição.
  // A persistência do Drizzle é coberta pelo `pnpm test:integration` (P13), fora desta execução.
  coverageExclude: ['src/shared/testing/**', 'scripts/migrate.ts', 'src/customers/drizzle/**'],
});
