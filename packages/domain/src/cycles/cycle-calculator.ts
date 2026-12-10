import type { DueDay } from '../customers/due-day';
import { assertIsoDate, type IsoDate } from '../shared/values';
import { dayOf, plusDays, plusMonths, withDay } from './calendar';
import { toCaptureDate } from './capture-date';
import { isValidClosingOffset, type CycleConfig } from './cycle-config';

/** Ciclo de fatura de um cliente (RF-32). */
export interface Cycle {
  /** Vencimento, sempre no `dueDay` do cliente. */
  readonly dueDate: IsoDate;
  /** Vencimento menos `closingOffsetDays`, inclusive (CY-02). */
  readonly closingDate: IsoDate;
  /** Dia seguinte ao fechamento do ciclo anterior. */
  readonly startDate: IsoDate;
}

export interface CycleCalculator {
  readonly config: CycleConfig;
  toCaptureDate(createdAt: string): IsoDate;
  closingDateFor(dueDate: IsoDate): IsoDate;
  resolveCycle(captureDate: IsoDate, dueDay: DueDay): Cycle;
  advanceCycle(cycle: Cycle, offset: number, dueDay: DueDay): Cycle;
}

/**
 * Dias de vencimento aceitos pelos cálculos. `cycles` só importa tipos de `customers` (P15), então
 * repete a lista. Um teste confere que ela é igual a `DUE_DAYS`.
 */
export const CYCLE_DUE_DAYS: ReadonlySet<number> = new Set<DueDay>([5, 10, 15, 20, 25]);

/** Meses examinados por `resolveCycle`, a partir do mês da captura (business-logic-model 1.4). */
const SEARCH_MONTHS = 3;

function assertDueDay(dueDay: number): void {
  if (!CYCLE_DUE_DAYS.has(dueDay)) {
    throw new RangeError('dueDay: deve ser 5, 10, 15, 20 ou 25');
  }
}

/**
 * Cria o calculador de ciclos (CY-01 a CY-10). Todas as funções são puras: sem relógio, sem banco
 * e sem estado. Entradas inválidas lançam `RangeError`.
 */
export function createCycleCalculator(config: CycleConfig): CycleCalculator {
  if (!isValidClosingOffset(config.closingOffsetDays)) {
    throw new RangeError('closingOffsetDays: deve ser um inteiro de 1 a 20');
  }
  const frozen: CycleConfig = Object.freeze({ closingOffsetDays: config.closingOffsetDays });

  const closingDateFor = (dueDate: IsoDate): IsoDate =>
    plusDays(assertIsoDate(dueDate, 'dueDate'), -frozen.closingOffsetDays);

  const cycleFor = (dueDate: IsoDate): Cycle => ({
    dueDate,
    closingDate: closingDateFor(dueDate),
    startDate: plusDays(closingDateFor(plusMonths(dueDate, -1)), 1),
  });

  const resolveCycle = (captureDate: IsoDate, dueDay: DueDay): Cycle => {
    assertIsoDate(captureDate, 'captureDate');
    assertDueDay(dueDay);
    const firstDue = withDay(captureDate, dueDay);
    for (let month = 0; month < SEARCH_MONTHS - 1; month++) {
      const dueDate = plusMonths(firstDue, month);
      if (closingDateFor(dueDate) >= captureDate) return cycleFor(dueDate);
    }
    // O terceiro mês sempre contém a captura: com deslocamento de 1 a 20 e dia de 5 a 25, o
    // fechamento dele cai no mínimo no dia 13 do mês seguinte ao da captura (P-02 e P-03 conferem).
    return cycleFor(plusMonths(firstDue, SEARCH_MONTHS - 1));
  };

  const advanceCycle = (cycle: Cycle, offset: number, dueDay: DueDay): Cycle => {
    assertDueDay(dueDay);
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new RangeError('offset: deve ser um inteiro maior ou igual a 0');
    }
    const dueDate = assertIsoDate(cycle.dueDate, 'cycle.dueDate');
    if (dayOf(dueDate) !== dueDay) {
      throw new RangeError('cycle.dueDate: o dia deve ser igual a dueDay');
    }
    return cycleFor(plusMonths(dueDate, offset));
  };

  return {
    config: frozen,
    toCaptureDate,
    closingDateFor,
    resolveCycle,
    advanceCycle,
  };
}
