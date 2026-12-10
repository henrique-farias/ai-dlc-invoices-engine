import { DEFAULT_LINE_THRESHOLD, definePackageConfig } from '../vitest.shared';

const config = definePackageConfig({
  coverageThreshold: DEFAULT_LINE_THRESHOLD,
  coverageInclude: ['lib/**/*.ts'],
  // O fixture só existe para o teste de carga do bundle (P4).
  coverageExclude: ['lib/fixtures/**'],
});

// A síntese com `NodejsFunction` empacota com o esbuild e leva alguns segundos por teste.
export default { ...config, test: { ...config.test, testTimeout: 60_000 } };
