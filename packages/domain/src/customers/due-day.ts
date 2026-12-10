/** Dia de vencimento escolhido pelo cliente (RF-31, CU-03). */
export type DueDay = 5 | 10 | 15 | 20 | 25;

export const DUE_DAYS: readonly DueDay[] = [5, 10, 15, 20, 25];

export function isDueDay(value: unknown): value is DueDay {
  return typeof value === 'number' && (DUE_DAYS as readonly number[]).includes(value);
}
