import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { ConfigError } from '../shared/errors';
import { blankStringArb, closingOffsetArb, PII_SENTINEL } from '../shared/testing/generators';
import { loadCycleConfig } from './cycle-config';

// NFR-DMB-13: todo inteiro de 1 a 20, com espaços nas pontas, vira a configuração
test.prop([closingOffsetArb(), blankStringArb(), blankStringArb()])(
  'inteiro de 1 a 20 vira a configuração',
  (offset, before, after) => {
    expect(loadCycleConfig({ CLOSING_OFFSET_DAYS: `${before}${String(offset)}${after}` })).toEqual({
      closingOffsetDays: offset,
    });
  },
);

const invalidArb = fc.oneof(
  fc.string().filter((s) => !/^\s*(0?[1-9]|1\d|20)\s*$/.test(s)),
  fc.integer({ min: 21, max: 10_000 }).map(String),
  fc.constant(PII_SENTINEL),
);

// NFR-DMB-13 e NFR-DMB-09: qualquer outro texto falha sem citar o valor
test.prop([invalidArb])('outro texto lança ConfigError sem o valor na mensagem', (value) => {
  let caught: unknown;
  try {
    loadCycleConfig({ CLOSING_OFFSET_DAYS: value });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ConfigError);
  expect((caught as ConfigError).message).toBe(
    'Missing or invalid environment variable: CLOSING_OFFSET_DAYS',
  );
});
