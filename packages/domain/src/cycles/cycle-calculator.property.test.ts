import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { closingOffsetArb, dueDayArb, isoDateArb } from '../shared/testing/generators';
import { createCycleCalculator } from './cycle-calculator';

/*
 * Aritmética de datas independente do date-fns, usada como modelo nos oráculos.
 * Trabalha em dias desde a época, em UTC.
 */
const DAY_MS = 86_400_000;
const toDays = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const fromDays = (days: number): string => new Date(days * DAY_MS).toISOString().slice(0, 10);
const shiftMonths = (iso: string, months: number): string => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
};
const dayOf = (iso: string): number => Number(iso.slice(8, 10));

const inputArb = fc.record({
  captureDate: isoDateArb(2020, 2035),
  dueDay: dueDayArb(),
  offset: closingOffsetArb(),
});

// P-01 (invariante): fechamento é sempre o vencimento menos o parâmetro
test.prop([
  fc.integer({ min: 2026, max: 2030 }),
  fc.integer({ min: 1, max: 12 }),
  dueDayArb(),
  closingOffsetArb(),
])(
  'o fechamento fica exatamente closingOffsetDays antes do vencimento',
  (year, month, dueDay, offset) => {
    const dueDate = `${String(year)}-${String(month).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
    const closing = createCycleCalculator({ closingOffsetDays: offset }).closingDateFor(dueDate);
    expect(toDays(dueDate) - toDays(closing)).toBe(offset);
  },
);

// P-02 (invariante): o ciclo contém a captura e respeita o dia de vencimento
test.prop([inputArb])(
  'o ciclo resolvido contém a data de captura',
  ({ captureDate, dueDay, offset }) => {
    const cycles = createCycleCalculator({ closingOffsetDays: offset });
    const cycle = cycles.resolveCycle(captureDate, dueDay);
    expect(cycle.startDate <= captureDate && captureDate <= cycle.closingDate).toBe(true);
    expect(dayOf(cycle.dueDate)).toBe(dueDay);
    expect(cycle.closingDate).toBe(cycles.closingDateFor(cycle.dueDate));
  },
);

// P-03 (oracle): igual a uma busca ingênua, dia a dia
test.prop([inputArb])('igual à busca ingênua dia a dia', ({ captureDate, dueDay, offset }) => {
  let day = toDays(captureDate);
  // Anda até achar um dia que seja fechamento de um vencimento no dueDay.
  while (dayOf(fromDays(day + offset)) !== dueDay) day += 1;
  const dueDate = fromDays(day + offset);
  const previousClosing = fromDays(toDays(shiftMonths(dueDate, -1)) - offset);
  expect(
    createCycleCalculator({ closingOffsetDays: offset }).resolveCycle(captureDate, dueDay),
  ).toEqual({
    dueDate,
    closingDate: fromDays(day),
    startDate: fromDays(toDays(previousClosing) + 1),
  });
});

// P-04 (invariante): toda data pertence a exatamente um ciclo
test.prop([inputArb])(
  'início e fechamento resolvem o mesmo ciclo, e o dia seguinte o próximo',
  ({ captureDate, dueDay, offset }) => {
    const cycles = createCycleCalculator({ closingOffsetDays: offset });
    const cycle = cycles.resolveCycle(captureDate, dueDay);
    expect(cycles.resolveCycle(cycle.startDate, dueDay)).toEqual(cycle);
    expect(cycles.resolveCycle(cycle.closingDate, dueDay)).toEqual(cycle);
    expect(cycles.resolveCycle(fromDays(toDays(cycle.closingDate) + 1), dueDay)).toEqual(
      cycles.advanceCycle(cycle, 1, dueDay),
    );
  },
);

// P-05 (invariante): ciclos consecutivos são contíguos
test.prop([inputArb, fc.integer({ min: 0, max: 36 })])(
  'o início do ciclo seguinte é o dia depois do fechamento',
  ({ captureDate, dueDay, offset }, n) => {
    const cycles = createCycleCalculator({ closingOffsetDays: offset });
    const cycle = cycles.advanceCycle(cycles.resolveCycle(captureDate, dueDay), n, dueDay);
    const next = cycles.advanceCycle(cycle, 1, dueDay);
    expect(toDays(next.startDate)).toBe(toDays(cycle.closingDate) + 1);
  },
);

// P-06 (induction): avançar a + b é avançar a e depois b
test.prop([inputArb, fc.integer({ min: 0, max: 36 }), fc.integer({ min: 0, max: 36 })])(
  'advanceCycle(c, a + b) = advanceCycle(advanceCycle(c, a), b) e advanceCycle(c, 0) = c',
  ({ captureDate, dueDay, offset }, a, b) => {
    const cycles = createCycleCalculator({ closingOffsetDays: offset });
    const cycle = cycles.resolveCycle(captureDate, dueDay);
    expect(cycles.advanceCycle(cycle, 0, dueDay)).toEqual(cycle);
    expect(cycles.advanceCycle(cycle, a + b, dueDay)).toEqual(
      cycles.advanceCycle(cycles.advanceCycle(cycle, a, dueDay), b, dueDay),
    );
  },
);
