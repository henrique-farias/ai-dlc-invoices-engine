import { stageArb } from '@engine/domain/testing';
import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { STAGES, StageError, parseStage, resourceName, stackName } from './stage';

const suffixArb = fc.stringMatching(/^[a-z][a-z0-9-]{0,20}$/);
const unitArb = fc.constantFrom(
  'Data',
  'Ingestion',
  'Closing',
  'QueryApi',
  'Web',
  'Simulator',
) satisfies fc.Arbitrary<Parameters<typeof stackName>[0]>;

test.prop([fc.anything().filter((v) => !(STAGES as readonly unknown[]).includes(v))])(
  'only dev and prod pass parseStage',
  (value) => {
    expect(() => parseStage(value)).toThrow(StageError);
  },
);

test.prop([stageArb()])('dev and prod are returned unchanged', (stage) => {
  expect(parseStage(stage)).toBe(stage);
});

test.prop([stageArb(), suffixArb])(
  'every resource name contains the stage and the project prefix',
  (stage, suffix) => {
    const name = resourceName(stage, suffix);
    expect(name.startsWith(`card-invoice-engine-${stage}-`)).toBe(true);
    expect(name.endsWith(suffix)).toBe(true);
  },
);

test.prop([suffixArb, unitArb])('the same suffix never collides between stages', (suffix, unit) => {
  expect(resourceName('dev', suffix)).not.toBe(resourceName('prod', suffix));
  expect(stackName(unit, 'dev')).not.toBe(stackName(unit, 'prod'));
});
