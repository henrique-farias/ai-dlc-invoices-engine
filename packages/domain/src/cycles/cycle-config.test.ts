import { describe, expect, it } from 'vitest';
import { ConfigError } from '../shared/errors';
import { CYCLE_RULE_LABELS, CYCLE_RULES } from './cycle-rule';
import { isValidClosingOffset, loadCycleConfig } from './cycle-config';

describe('loadCycleConfig', () => {
  it.each([
    ['7', 7],
    ['1', 1],
    ['20', 20],
    [' 5 ', 5],
    ['07', 7],
  ])('CLOSING_OFFSET_DAYS=%j vira %d', (value, expected) => {
    expect(loadCycleConfig({ CLOSING_OFFSET_DAYS: value })).toEqual({
      closingOffsetDays: expected,
    });
  });

  it.each([undefined, '', '   ', '0', '21', '7.5', '-3', 'sete', '1e1', '100'])(
    'recusa %j com ConfigError que cita só o nome da variável',
    (value) => {
      try {
        loadCycleConfig(value === undefined ? {} : { CLOSING_OFFSET_DAYS: value });
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        expect((error as ConfigError).missing).toEqual(['CLOSING_OFFSET_DAYS']);
        expect((error as ConfigError).message).toBe(
          'Missing or invalid environment variable: CLOSING_OFFSET_DAYS',
        );
      }
    },
  );
});

describe('isValidClosingOffset', () => {
  it('aceita só inteiros de 1 a 20', () => {
    expect(isValidClosingOffset(1)).toBe(true);
    expect(isValidClosingOffset(20)).toBe(true);
    expect(isValidClosingOffset(0)).toBe(false);
    expect(isValidClosingOffset(21)).toBe(false);
    expect(isValidClosingOffset(2.5)).toBe(false);
    expect(isValidClosingOffset('7')).toBe(false);
  });
});

describe('CycleRule', () => {
  it('tem um rótulo em português para cada regra (CY-09)', () => {
    expect(CYCLE_RULES).toEqual(['regular', 'late-arrival-shift', 'closed-invoice-credit']);
    expect(CYCLE_RULE_LABELS).toEqual({
      regular: 'Ciclo da compra',
      'late-arrival-shift': 'Deslocado: ciclo já fechado',
      'closed-invoice-credit': 'Crédito na fatura aberta',
    });
  });
});
