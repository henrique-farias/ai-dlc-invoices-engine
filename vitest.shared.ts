/**
 * Configuração comum do Vitest, importada pelo `vitest.config.ts` de cada pacote (LC-11).
 *
 * Testes de exemplo em `*.test.ts` e de propriedade em `*.property.test.ts`, na pasta do código
 * (NFR-FND-14). Testes de integração (`*.integration.test.ts`) ficam fora desta execução e rodam
 * em Build and Test.
 */
import { fileURLToPath } from 'node:url';
import { defineConfig, type ViteUserConfig } from 'vitest/config';

const setupFile = fileURLToPath(new URL('./vitest.setup.ts', import.meta.url));

/** Limite global de linhas cobertas (NFR-FND-10). */
export const DEFAULT_LINE_THRESHOLD = 80;

export interface PackageTestOptions {
  /** Liga a cobertura mínima. Pacotes ainda sem código ficam sem limite (premissa 12 do plano). */
  coverageThreshold?: number;
  /** Arquivos incluídos na medição de cobertura. */
  coverageInclude?: string[];
  /** Arquivos fora da medição (geradores de teste, composition roots, fixtures). */
  coverageExclude?: string[];
  /**
   * Limites por padrão de arquivo, além do limite global (LC-27). Exemplo: 100% de linhas e de
   * ramos em `src/cycles/**` (NFR-DMB-15).
   */
  coverageThresholdsByGlob?: Record<string, { lines?: number; branches?: number }>;
}

export function definePackageConfig(options: PackageTestOptions = {}): ViteUserConfig {
  const threshold = options.coverageThreshold;
  return defineConfig({
    test: {
      include: ['**/*.test.ts'],
      exclude: ['**/node_modules/**', '**/cdk.out/**', '**/*.integration.test.ts'],
      setupFiles: [setupFile],
      passWithNoTests: true,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json-summary'],
        include: options.coverageInclude ?? ['src/**/*.ts'],
        exclude: ['**/*.test.ts', '**/index.ts', ...(options.coverageExclude ?? [])],
        ...(threshold === undefined
          ? {}
          : { thresholds: { lines: threshold, ...options.coverageThresholdsByGlob } }),
      },
    },
  });
}
