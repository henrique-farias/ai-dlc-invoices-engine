import { describe, expect, it } from 'vitest';
import { assertCents, isCents } from './cents';
import { assertIsoDate, isIsoDate, toSaoPauloDate } from './iso-date';

const SENTINEL = 'TITULAR-SENTINELA-LGPD';

describe('Cents', () => {
  it('aceita inteiros seguros, inclusive zero e negativos', () => {
    for (const value of [
      0,
      1,
      -1,
      15000,
      -2990,
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
    ]) {
      expect(isCents(value)).toBe(true);
      expect(assertCents(value, 'amount')).toBe(value);
    }
  });

  it('recusa fração, NaN, infinito, inteiro fora do limite seguro e texto', () => {
    for (const value of [0.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, '100', null]) {
      expect(isCents(value)).toBe(false);
      expect(() => assertCents(value, 'amount')).toThrow(RangeError);
    }
  });

  it('cita o campo e nunca o valor na mensagem', () => {
    expect(() => assertCents(SENTINEL, 'amount')).toThrow(
      /^amount: deve ser um inteiro seguro em centavos$/,
    );
  });
});

describe('IsoDate', () => {
  it('aceita datas que existem no calendário', () => {
    for (const value of ['2027-01-10', '2028-02-29', '1970-01-01', '9999-12-31', '2026-12-31']) {
      expect(isIsoDate(value)).toBe(true);
      expect(assertIsoDate(value, 'dueDate')).toBe(value);
    }
  });

  it('recusa datas inexistentes, fora do formato ou do intervalo de anos', () => {
    for (const value of [
      '2027-02-29',
      '2027-13-01',
      '2027-00-10',
      '2027-04-31',
      '2027-01-00',
      '1969-12-31',
      '27-01-10',
      '2027-1-10',
      '2027-01-10T00:00:00Z',
      ' 2027-01-10',
      20270110,
      undefined,
    ]) {
      expect(isIsoDate(value)).toBe(false);
    }
  });

  it('cita o campo e nunca o valor na mensagem', () => {
    expect(() => assertIsoDate(SENTINEL, 'dueDate')).toThrow(
      /^dueDate: deve ser uma data válida no formato AAAA-MM-DD$/,
    );
  });
});

describe('toSaoPauloDate', () => {
  it('converte o instante para a data civil de São Paulo', () => {
    expect(toSaoPauloDate(new Date('2027-01-04T02:59:59Z'))).toBe('2027-01-03');
    expect(toSaoPauloDate(new Date('2027-01-04T03:00:00Z'))).toBe('2027-01-04');
  });

  it('usa o horário de verão histórico (antes de 2019, UTC-2)', () => {
    // 2018-12-01T02:30Z é 00:30 de 01/dez em UTC-2. Com -03:00 fixo daria 30/nov.
    expect(toSaoPauloDate(new Date('2018-12-01T02:30:00Z'))).toBe('2018-12-01');
  });

  it('recusa instante inválido', () => {
    expect(() => toSaoPauloDate(new Date('invalido'))).toThrow(RangeError);
  });
});
