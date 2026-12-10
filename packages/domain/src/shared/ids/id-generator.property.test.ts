import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { createUuidV7Generator } from './id-generator';

const ids = createUuidV7Generator();

// P-18 (invariante): ids do mesmo processo são estritamente crescentes
test.prop([fc.integer({ min: 2, max: 200 })])(
  'uma sequência de ids do mesmo processo é estritamente crescente',
  (count) => {
    const generated = Array.from({ length: count }, () => ids.newId());
    for (let i = 1; i < generated.length; i++) {
      const previous = generated[i - 1] ?? '';
      const current = generated[i] ?? '';
      expect(current > previous).toBe(true);
    }
  },
);
