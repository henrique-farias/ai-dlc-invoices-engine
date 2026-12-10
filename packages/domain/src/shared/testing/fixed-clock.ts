import type { Clock } from '../time';
import { toSaoPauloDate } from '../values';

/** Relógio parado em um instante, para testes (P14). */
export function createFixedClock(instant: Date | string = '2027-01-04T15:00:00Z'): Clock {
  const fixed = new Date(instant);
  return {
    now: () => new Date(fixed.getTime()),
    today: () => toSaoPauloDate(fixed),
  };
}
