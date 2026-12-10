import { OutputFormat, type BundlingOptions } from 'aws-cdk-lib/aws-lambda-nodejs';
import type { BuildOptions } from 'esbuild';

/** Alvo do esbuild, igual ao runtime `nodejs22.x`. */
export const LAMBDA_NODE_TARGET = 'node22';

/**
 * Banner que devolve `require` ao bundle ESM, para dependências CommonJS que chamam `require`
 * dinamicamente (risco R1, padrão P3).
 */
export const ESM_REQUIRE_BANNER =
  "import { createRequire } from 'module'; const require = createRequire(import.meta.url);";

/** `module` antes de `main`, para preferir a versão ESM das dependências. */
export const LAMBDA_MAIN_FIELDS = ['module', 'main'];

/**
 * Opções de empacotamento de todas as Lambdas (LC-02). O SDK da AWS vai dentro do bundle
 * (`externalModules: []`, Q2 = A do NFR Design).
 */
export const lambdaBundling: BundlingOptions = {
  format: OutputFormat.ESM,
  target: LAMBDA_NODE_TARGET,
  sourceMap: true,
  banner: ESM_REQUIRE_BANNER,
  externalModules: [],
  mainFields: LAMBDA_MAIN_FIELDS,
};

/**
 * As mesmas opções na forma da API do esbuild, para o teste de carga do bundle (P4).
 * Derivadas das mesmas constantes, para não divergir do `NodejsFunction`.
 */
export function esbuildOptionsForLambda(): BuildOptions {
  return {
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: LAMBDA_NODE_TARGET,
    sourcemap: true,
    banner: { js: ESM_REQUIRE_BANNER },
    external: [...(lambdaBundling.externalModules ?? [])],
    mainFields: [...LAMBDA_MAIN_FIELDS],
  };
}
