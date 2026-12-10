/**
 * Prova que `FC_SEED` reproduz a sequência gerada (NFR-FND-13), usando a mesma função do
 * `vitest.setup.ts`.
 */
import { fc, test } from '@fast-check/vitest';
import { describe, expect, it } from 'vitest';
import { PROPERTY_NUM_RUNS, fastCheckConfigFromEnv } from '../../../../../vitest.fast-check';

const sampleArb = fc.array(fc.integer(), { minLength: 1, maxLength: 20 });
const int32Arb = fc.integer({ min: -0x80000000, max: 0x7fffffff });

test.prop([int32Arb])('the same FC_SEED generates the same sequence twice', (seed) => {
  const config = fastCheckConfigFromEnv({ FC_SEED: String(seed) });
  expect(config).toEqual({ numRuns: PROPERTY_NUM_RUNS, seed });

  const first = fc.sample(sampleArb, { seed: config.seed, numRuns: 10 });
  const second = fc.sample(sampleArb, { seed: config.seed, numRuns: 10 });
  expect(second).toEqual(first);
});

describe('fastCheckConfigFromEnv', () => {
  it('keeps the seed random when FC_SEED is absent or blank', () => {
    expect(fastCheckConfigFromEnv({})).toEqual({ numRuns: 100 });
    expect(fastCheckConfigFromEnv({ FC_SEED: '  ' })).toEqual({ numRuns: 100 });
  });

  it.each(['abc', '1.5', '4294967296'])('rejects the invalid seed "%s"', (value) => {
    expect(() => fastCheckConfigFromEnv({ FC_SEED: value })).toThrow(/FC_SEED/);
  });

  it('applies 100 runs to every property in this run', () => {
    expect(fc.readConfigureGlobal().numRuns).toBe(100);
  });
});
