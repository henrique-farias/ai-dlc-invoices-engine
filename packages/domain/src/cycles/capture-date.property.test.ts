import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { instantTextArb } from '../shared/testing/generators';
import { toCaptureDate } from './capture-date';

const THREE_HOURS_MS = 3 * 3_600_000;

// P-07 (oracle): de 2020 a 2035, São Paulo é sempre UTC-3 (sem horário de verão desde 2019)
test.prop([instantTextArb()])(
  'a data de captura é a data UTC do instante menos 3 horas',
  (instant) => {
    const expected = new Date(instant.expectedMs - THREE_HOURS_MS).toISOString().slice(0, 10);
    expect(toCaptureDate(instant.text)).toBe(expected);
  },
);

// P-08 (invariante): sem fuso é UTC, e a fração além do milissegundo não muda nada
test.prop([instantTextArb().filter((i) => i.zone === 'none')])(
  'texto sem fuso dá o mesmo resultado que o texto com Z',
  (instant) => {
    expect(toCaptureDate(instant.text)).toBe(toCaptureDate(`${instant.text}Z`));
  },
);

test.prop([
  instantTextArb(),
  fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 1, maxLength: 6 }),
])('dígitos da fração depois do terceiro não mudam o resultado', (instant, extra) => {
  const match = /^(.*T\d{2}:\d{2}:\d{2}\.\d{3})(\d*)(.*)$/.exec(instant.text);
  fc.pre(match !== null);
  const [, head = '', , zone = ''] = match;
  expect(toCaptureDate(`${head}${extra.join('')}${zone}`)).toBe(toCaptureDate(`${head}${zone}`));
});
