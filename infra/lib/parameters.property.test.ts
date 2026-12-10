import { isValidClosingOffset, loadCycleConfig } from '@engine/domain';
import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { CLOSING_OFFSET_ALLOWED_PATTERN } from './parameters';

const pattern = new RegExp(CLOSING_OFFSET_ALLOWED_PATTERN);

// O padrão do SSM aceita exatamente os valores que o domínio aceita (CY-01)
test.prop([fc.integer({ min: -100, max: 1000 })])(
  'o padrão aceita exatamente os inteiros de 1 a 20',
  (value) => {
    expect(pattern.test(String(value))).toBe(isValidClosingOffset(value));
  },
);

test.prop([fc.oneof(fc.string({ maxLength: 4 }), fc.integer({ min: -5, max: 99 }).map(String))])(
  'todo texto aceito pelo padrão também é aceito por loadCycleConfig',
  (value) => {
    if (pattern.test(value)) {
      expect(loadCycleConfig({ CLOSING_OFFSET_DAYS: value }).closingOffsetDays).toBe(Number(value));
    }
  },
);
