import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import {
  metricNameArb,
  metricUnitArb,
  metricValueArb,
  nonBlankStringArb,
} from '../testing/generators';
import { METRIC_NAMESPACE, emitMetric } from './emit-metric';

const metricInputArb = fc.record({
  name: metricNameArb(),
  value: metricValueArb(),
  unit: metricUnitArb(),
  dimensions: fc.record({ Stage: nonBlankStringArb() }),
});

test.prop([metricInputArb])(
  'JSON.parse of the line gives back name, value, unit and Stage (round trip)',
  (input) => {
    const lines: string[] = [];
    emitMetric(input, (line) => lines.push(line));

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? '') as Record<string, unknown> & {
      _aws: {
        CloudWatchMetrics: {
          Namespace: string;
          Dimensions: string[][];
          Metrics: { Name: string; Unit: string }[];
        }[];
      };
    };
    const directive = parsed._aws.CloudWatchMetrics[0];
    expect(directive?.Namespace).toBe(METRIC_NAMESPACE);
    expect(directive?.Dimensions).toEqual([['Stage']]);
    expect(directive?.Metrics).toEqual([{ Name: input.name, Unit: input.unit }]);
    expect(parsed.Stage).toBe(input.dimensions.Stage);
    // JSON não distingue -0 de 0. O CloudWatch também não.
    expect(parsed[input.name]).toBe(Object.is(input.value, -0) ? 0 : input.value);
  },
);
