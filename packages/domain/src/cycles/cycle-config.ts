import { ConfigError } from '../shared/errors';

/** Parâmetro global do ciclo (RF-31, CY-01). */
export interface CycleConfig {
  /** Dias entre o fechamento e o vencimento, de 1 a 20. */
  readonly closingOffsetDays: number;
}

export const MIN_CLOSING_OFFSET_DAYS = 1;
export const MAX_CLOSING_OFFSET_DAYS = 20;
export const DEFAULT_CLOSING_OFFSET_DAYS = 7;

/** Variável de ambiente com o valor resolvido do SSM na implantação (P11, NFR-DMB-12). */
export const CLOSING_OFFSET_ENV_VAR = 'CLOSING_OFFSET_DAYS';

export function isValidClosingOffset(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_CLOSING_OFFSET_DAYS &&
    value <= MAX_CLOSING_OFFSET_DAYS
  );
}

const DIGITS = /^\d{1,2}$/;

/**
 * Lê `CLOSING_OFFSET_DAYS` uma vez, na inicialização (NFR-DMB-13). Ausente, vazio, não inteiro ou
 * fora de 1 a 20 lança `ConfigError` com o nome da variável, sem o valor.
 */
export function loadCycleConfig(env: Readonly<Record<string, string | undefined>>): CycleConfig {
  const raw = env[CLOSING_OFFSET_ENV_VAR]?.trim() ?? '';
  const value = DIGITS.test(raw) ? Number(raw) : Number.NaN;
  if (!isValidClosingOffset(value)) {
    throw new ConfigError(`Missing or invalid environment variable: ${CLOSING_OFFSET_ENV_VAR}`, [
      CLOSING_OFFSET_ENV_VAR,
    ]);
  }
  return { closingOffsetDays: value };
}
