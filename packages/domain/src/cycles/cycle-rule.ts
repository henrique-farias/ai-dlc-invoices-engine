/** Regra de ciclo gravada em cada lançamento (RF-14, RF-62, CY-09). A U3 pode acrescentar valores. */
export type CycleRule = 'regular' | 'late-arrival-shift' | 'closed-invoice-credit';

export const CYCLE_RULES: readonly CycleRule[] = [
  'regular',
  'late-arrival-shift',
  'closed-invoice-credit',
];

/** Rótulos da tela (U7). */
export const CYCLE_RULE_LABELS: Readonly<Record<CycleRule, string>> = {
  regular: 'Ciclo da compra',
  'late-arrival-shift': 'Deslocado: ciclo já fechado',
  'closed-invoice-credit': 'Crédito na fatura aberta',
};
