import { afterEach, describe, expect, it, vi } from 'vitest';
import { emitMetric } from './emit-metric';

describe('emitMetric', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('writes one EMF line with namespace, Stage dimension and value', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'));
    const lines: string[] = [];

    emitMetric(
      {
        name: 'IngestToLedgerLatencyMs',
        value: 1234,
        unit: 'Milliseconds',
        dimensions: { Stage: 'dev' },
      },
      (line) => lines.push(line),
    );

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toEqual({
      _aws: {
        Timestamp: Date.parse('2026-12-10T12:00:00.000Z'),
        CloudWatchMetrics: [
          {
            Namespace: 'CardInvoiceEngine',
            Dimensions: [['Stage']],
            Metrics: [{ Name: 'IngestToLedgerLatencyMs', Unit: 'Milliseconds' }],
          },
        ],
      },
      Stage: 'dev',
      IngestToLedgerLatencyMs: 1234,
    });
  });

  it('writes to standard output by default, ending with a newline', () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

    emitMetric({ name: 'Processed', value: 1, unit: 'Count', dimensions: { Stage: 'prod' } });

    expect(write).toHaveBeenCalledTimes(1);
    const output = String(write.mock.calls[0]?.[0]);
    expect(output.endsWith('\n')).toBe(true);
    expect(output.split('\n')).toHaveLength(2);
  });

  it.each(['', '_aws', 'Stage'])('rejects the reserved or empty name "%s"', (name) => {
    expect(() => {
      emitMetric({ name, value: 1, unit: 'Count', dimensions: { Stage: 'dev' } }, () => undefined);
    }).toThrow(TypeError);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('rejects the non-finite value %s', (value) => {
    expect(() => {
      emitMetric(
        { name: 'Latency', value, unit: 'None', dimensions: { Stage: 'dev' } },
        () => undefined,
      );
    }).toThrow(TypeError);
  });
});
