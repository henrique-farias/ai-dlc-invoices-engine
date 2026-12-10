import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { PII_SENTINEL } from '../shared/testing/generators';
import { isDueDay } from './due-day';
import { parseRegisterCustomerInput } from './register-customer-input';

// P-11 (invariante): só 5, 10, 15, 20 e 25 são aceitos
test.prop([fc.integer({ min: -1000, max: 1000 })])('só os cinco dias permitidos passam', (day) => {
  const allowed = [5, 10, 15, 20, 25].includes(day);
  expect(isDueDay(day)).toBe(allowed);
  const parse = () => parseRegisterCustomerInput({ name: 'Ana', dueDay: day, cardIds: ['c-1'] });
  if (allowed) expect(parse().dueDay).toBe(day);
  else expect(parse).toThrow(RangeError);
});

/** Entrada inválida com a sentinela em um dos campos. */
const invalidWithSentinelArb = fc.oneof(
  fc.constant({ name: `${PII_SENTINEL}${'x'.repeat(120)}`, dueDay: 10, cardIds: ['c-1'] }),
  fc.constant({ name: PII_SENTINEL, dueDay: PII_SENTINEL, cardIds: ['c-1'] }),
  fc.constant({ name: 'Ana', dueDay: 10, cardIds: [`${PII_SENTINEL} com espaço`] }),
  fc.constant({ name: 'Ana', dueDay: 10, cardIds: [PII_SENTINEL, PII_SENTINEL] }),
  fc.constant({ name: 'Ana', dueDay: 10, cardIds: PII_SENTINEL }),
  fc.constant(PII_SENTINEL),
  fc.record({
    name: fc.oneof(fc.constant(PII_SENTINEL), fc.string()),
    dueDay: fc.oneof(fc.constant(PII_SENTINEL), fc.integer({ min: 26, max: 99 })),
    cardIds: fc.oneof(fc.constant([PII_SENTINEL]), fc.array(fc.string(), { maxLength: 3 })),
  }),
);

// NFR-DMB-09: a mensagem nunca traz o valor recebido
test.prop([invalidWithSentinelArb])('a mensagem do erro não contém o valor recebido', (input) => {
  let caught: unknown;
  try {
    parseRegisterCustomerInput(input);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(RangeError);
  expect((caught as RangeError).message).not.toContain(PII_SENTINEL);
});
