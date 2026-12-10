import type { IdGenerator } from '../ids';

/**
 * Ids previsíveis no formato de UUID v7 (versão `7`, variante `8`), crescentes na comparação de
 * texto. Para testes (P14).
 */
export function createSequentialIdGenerator(start = 1): IdGenerator {
  let next = start;
  return {
    newId: () => {
      const id = `018f0000-0000-7000-8000-${next.toString(16).padStart(12, '0')}`;
      next += 1;
      return id;
    },
  };
}
