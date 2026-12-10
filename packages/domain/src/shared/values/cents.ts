/** Valor em centavos: inteiro seguro, pode ser negativo ou zero (SH-01, RF-13, RF-25). */
export type Cents = number;

export function isCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/**
 * Confere que o valor é `Cents`. A mensagem do `RangeError` cita o campo e a regra, nunca o valor
 * recebido (SH-12).
 */
export function assertCents(value: unknown, field: string): Cents {
  if (!isCents(value)) {
    throw new RangeError(`${field}: deve ser um inteiro seguro em centavos`);
  }
  return value;
}
