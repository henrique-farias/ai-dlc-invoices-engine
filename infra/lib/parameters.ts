import { ssmPrefix, type Stage } from './stage';

/*
 * Contrato do parâmetro `closing-offset-days` (LC-30, U2). O `IngestionStack` da U4 cria o
 * parâmetro com estes valores, e os stacks da U4, U5 e U6 leem o valor na implantação e o entregam
 * às Lambdas como `CLOSING_OFFSET_DAYS` (Infrastructure Design da U2, seção 3).
 */

/** Variável de ambiente das Lambdas. Igual a `CLOSING_OFFSET_ENV_VAR` do domínio. */
export const CLOSING_OFFSET_ENV_VAR = 'CLOSING_OFFSET_DAYS';

/** Valor inicial (RF-31). Não muda no código depois da primeira implantação (seção 3.3). */
export const CLOSING_OFFSET_DEFAULT = '7';

/** Inteiros de 1 a 20 (CY-01). O SSM recusa um `put-parameter` fora do padrão. */
export const CLOSING_OFFSET_ALLOWED_PATTERN = '^([1-9]|1[0-9]|20)$';

export const CLOSING_OFFSET_DESCRIPTION =
  'Dias entre o fechamento e o vencimento da fatura (RF-31). Valores de 1 a 20.';

/** `/card-invoice-engine/<stage>/closing-offset-days`. */
export function closingOffsetParameterName(stage: Stage): string {
  return `${ssmPrefix(stage)}closing-offset-days`;
}
