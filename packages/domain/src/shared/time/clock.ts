import { toSaoPauloDate, type IsoDate } from '../values';

/** Relógio de negócio. `today()` é a data civil de `now()` em America/Sao_Paulo (SH-10). */
export interface Clock {
  now(): Date;
  today(): IsoDate;
}

/** Relógio do sistema. */
export function createSystemClock(): Clock {
  return {
    now: () => new Date(),
    today: () => toSaoPauloDate(new Date()),
  };
}
