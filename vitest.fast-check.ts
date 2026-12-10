/**
 * Configuração global do fast-check para todos os testes de propriedade (NFR-FND-12, NFR-FND-13).
 *
 * O `@fast-check/vitest` não lê variável de ambiente. Esta função traduz `FC_SEED` em uma
 * configuração para `fc.configureGlobal`, usada pelo `vitest.setup.ts`.
 */

/** Número de execuções de cada propriedade (Q8 = A do NFR Requirements). */
export const PROPERTY_NUM_RUNS = 100;

export interface FastCheckGlobalConfig {
  numRuns: number;
  seed?: number;
}

/**
 * Monta a configuração global a partir das variáveis de ambiente.
 * Sem `FC_SEED`, a semente fica aleatória. Com `FC_SEED`, a semente é fixada para reproduzir
 * uma falha. Um valor que não é inteiro de 32 bits gera erro, para não rodar com semente errada.
 */
export function fastCheckConfigFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): FastCheckGlobalConfig {
  const raw = env.FC_SEED?.trim();
  if (raw === undefined || raw === '') {
    return { numRuns: PROPERTY_NUM_RUNS };
  }
  if (!/^-?\d+$/.test(raw)) {
    throw new Error(`FC_SEED must be an integer, received "${raw}"`);
  }
  const seed = Number(raw);
  if (!Number.isSafeInteger(seed) || seed < -0x80000000 || seed > 0x7fffffff) {
    throw new Error(`FC_SEED must be a 32-bit integer, received "${raw}"`);
  }
  return { numRuns: PROPERTY_NUM_RUNS, seed };
}
