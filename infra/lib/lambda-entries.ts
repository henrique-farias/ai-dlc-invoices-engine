import { fileURLToPath } from 'node:url';

/** Módulo de entrada de uma Lambda, conferido pelo teste de carga do bundle (P4). */
export interface LambdaEntry {
  /** Identificador curto, usado no nome da função (`card-invoice-engine-<stage>-<id>`). */
  id: string;
  /** Unidade dona da Lambda. */
  unit: string;
  /** Caminho absoluto do módulo de entrada. */
  entry: string;
}

/** Caminho absoluto a partir da raiz do monorepo. */
export function repoPath(relative: string): string {
  return fileURLToPath(new URL(`../../${relative}`, import.meta.url));
}

/**
 * Registro das Lambdas do projeto. Cada unidade que cria uma Lambda acrescenta a sua entrada aqui
 * (U4 `api` e `consumer`, U5 `closing-job`, U8 `simulator`).
 */
export const lambdaEntries: readonly LambdaEntry[] = [];
