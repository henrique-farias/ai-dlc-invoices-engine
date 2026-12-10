import { addDays, addMonths, format } from 'date-fns';
import { assertIsoDate, type IsoDate } from '../shared/values';

/*
 * Contas de calendário sobre `IsoDate` (premissa 5 do plano). A data vira um `Date` ao meio-dia do
 * fuso do processo, o que afasta qualquer efeito de horário de verão, e volta pelo `format`.
 */

function toNoon(date: IsoDate): Date {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day, 12);
}

function fromNoon(date: Date): IsoDate {
  // Datas fora de 1970 a 9999 não são IsoDate (SH-02).
  return assertIsoDate(format(date, 'yyyy-MM-dd'), 'cycle');
}

export function plusDays(date: IsoDate, days: number): IsoDate {
  return fromNoon(addDays(toNoon(date), days));
}

/** Mesmo dia, `months` meses depois. Só é chamada com dia de 5 a 25, que existe em todo mês. */
export function plusMonths(date: IsoDate, months: number): IsoDate {
  return fromNoon(addMonths(toNoon(date), months));
}

/** Data com o mesmo ano e mês de `date` e o dia informado. */
export function withDay(date: IsoDate, day: number): IsoDate {
  return assertIsoDate(`${date.slice(0, 8)}${String(day).padStart(2, '0')}`, 'cycle');
}

export function dayOf(date: IsoDate): number {
  return Number(date.slice(8, 10));
}
