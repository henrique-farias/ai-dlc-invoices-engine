import { describe, expect, it } from 'vitest';
import { DUE_DAYS, type DueDay } from '../customers/due-day';
import { createCycleCalculator, CYCLE_DUE_DAYS, type Cycle } from './cycle-calculator';
import { DEFAULT_CLOSING_OFFSET_DAYS } from './cycle-config';

const cycles = createCycleCalculator({ closingOffsetDays: DEFAULT_CLOSING_OFFSET_DAYS });

describe('createCycleCalculator', () => {
  it.each([0, 21, 7.5, Number.NaN, -1])('recusa closingOffsetDays %s', (closingOffsetDays) => {
    expect(() => createCycleCalculator({ closingOffsetDays })).toThrow(RangeError);
  });

  it('guarda uma cópia congelada da configuração', () => {
    const config = { closingOffsetDays: 5 };
    const calculator = createCycleCalculator(config);
    config.closingOffsetDays = 9;
    expect(calculator.config).toEqual({ closingOffsetDays: 5 });
    expect(Object.isFrozen(calculator.config)).toBe(true);
  });

  it('usa a mesma lista de vencimentos de customers', () => {
    expect([...CYCLE_DUE_DAYS]).toEqual([...DUE_DAYS]);
  });

  it('toCaptureDate converte para a data de São Paulo', () => {
    expect(cycles.toCaptureDate('2027-01-04T01:30:00Z')).toBe('2027-01-03');
  });
});

describe('closingDateFor (US-4.2)', () => {
  it('vencimento 10/jan fecha em 03/jan (US-4.2 #2)', () => {
    expect(cycles.closingDateFor('2027-01-10')).toBe('2027-01-03');
  });

  it('vencimento 5/mar fecha em 26/fev em ano comum e 27/fev em ano bissexto (US-4.2 #3)', () => {
    expect(cycles.closingDateFor('2027-03-05')).toBe('2027-02-26');
    expect(cycles.closingDateFor('2028-03-05')).toBe('2028-02-27');
  });

  it('vencimento 5/jan fecha em 29/dez do ano anterior (US-4.2 #4)', () => {
    expect(cycles.closingDateFor('2027-01-05')).toBe('2026-12-29');
  });

  it('com o parâmetro em 5, o vencimento 10/jan fecha em 05/jan sem mudar o código (US-4.2 #5)', () => {
    expect(createCycleCalculator({ closingOffsetDays: 5 }).closingDateFor('2027-01-10')).toBe(
      '2027-01-05',
    );
  });

  it('vencimento 25 fecha no dia 18', () => {
    expect(cycles.closingDateFor('2027-06-25')).toBe('2027-06-18');
  });

  it('recusa data inválida', () => {
    expect(() => cycles.closingDateFor('2027-02-30')).toThrow(RangeError);
  });
});

describe('resolveCycle (S29, S30, S31)', () => {
  const jan: Cycle = { startDate: '2026-12-04', closingDate: '2027-01-03', dueDate: '2027-01-10' };
  const feb: Cycle = { startDate: '2027-01-04', closingDate: '2027-02-03', dueDate: '2027-02-10' };
  const mar: Cycle = { startDate: '2027-02-04', closingDate: '2027-03-03', dueDate: '2027-03-10' };

  it.each([
    ['2026-12-20', jan],
    ['2027-01-03', jan],
    ['2027-01-04', feb],
    ['2027-02-10', mar],
    ['2026-12-04', jan],
  ])('captura %s com vencimento dia 10', (captureDate, expected) => {
    expect(cycles.resolveCycle(captureDate, 10)).toEqual(expected);
  });

  it('vencimento dia 5: compra no dia 30 cai no ciclo de dois meses depois', () => {
    // 05/fev fecha em 29/jan. Uma compra em 30/jan vai para o vencimento de 05/mar.
    expect(cycles.resolveCycle('2027-01-30', 5)).toEqual({
      startDate: '2027-01-30',
      closingDate: '2027-02-26',
      dueDate: '2027-03-05',
    });
  });

  it('com deslocamento 20, a compra no fim do mês usa o terceiro mês da busca', () => {
    const wide = createCycleCalculator({ closingOffsetDays: 20 });
    // 05/fev fecha em 16/jan e 05/mar fecha em 13/fev. A compra de 31/jan fica em 05/mar.
    expect(wide.resolveCycle('2027-01-31', 5).dueDate).toBe('2027-03-05');
  });

  it('recusa data de captura inválida e vencimento fora da lista', () => {
    expect(() => cycles.resolveCycle('2027-13-01', 10)).toThrow(RangeError);
    expect(() => cycles.resolveCycle('2027-01-10', 7 as DueDay)).toThrow(RangeError);
  });

  it('recusa ciclo que sairia do intervalo de anos de IsoDate', () => {
    expect(() => cycles.resolveCycle('9999-12-31', 10)).toThrow(RangeError);
    expect(() => cycles.resolveCycle('1970-01-01', 5)).toThrow(RangeError);
  });
});

describe('advanceCycle', () => {
  it('parcelas de uma compra de 20/dez com vencimento 10 caem em jan, fev e mar (US-4.3 #2)', () => {
    const first = cycles.resolveCycle('2026-12-20', 10);
    expect([0, 1, 2].map((n) => cycles.advanceCycle(first, n, 10).dueDate)).toEqual([
      '2027-01-10',
      '2027-02-10',
      '2027-03-10',
    ]);
  });

  it('offset 0 devolve um ciclo igual', () => {
    const cycle = cycles.resolveCycle('2027-01-04', 10);
    expect(cycles.advanceCycle(cycle, 0, 10)).toEqual(cycle);
  });

  it('usa só o vencimento do ciclo, então avança ciclos gravados com outro deslocamento (CY-08)', () => {
    const stored: Cycle = {
      dueDate: '2027-01-10',
      closingDate: '2027-01-05',
      startDate: '2026-12-06',
    };
    expect(cycles.advanceCycle(stored, 1, 10)).toEqual({
      dueDate: '2027-02-10',
      closingDate: '2027-02-03',
      startDate: '2027-01-04',
    });
  });

  it('recusa offset negativo ou fracionário', () => {
    const cycle = cycles.resolveCycle('2027-01-04', 10);
    expect(() => cycles.advanceCycle(cycle, -1, 10)).toThrow(RangeError);
    expect(() => cycles.advanceCycle(cycle, 1.5, 10)).toThrow(RangeError);
  });

  it('recusa vencimento com dia diferente de dueDay, data inválida e dueDay fora da lista', () => {
    const cycle = cycles.resolveCycle('2027-01-04', 10);
    expect(() => cycles.advanceCycle(cycle, 1, 15)).toThrow(RangeError);
    expect(() => cycles.advanceCycle({ ...cycle, dueDate: '2027-02-31' }, 1, 10)).toThrow(
      RangeError,
    );
    expect(() => cycles.advanceCycle(cycle, 1, 11 as DueDay)).toThrow(RangeError);
  });
});
