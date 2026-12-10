import { describe, expect, it } from 'vitest';
import { DUE_DAYS, isDueDay } from './due-day';
import { normalizeNameKey } from './name-key';
import { parseRegisterCustomerInput } from './register-customer-input';

const VALID = { name: 'Cliente Teste S29 20261210T1500', dueDay: 10, cardIds: ['card-1'] };

describe('isDueDay (US-4.2 #1)', () => {
  it('aceita só 5, 10, 15, 20 e 25', () => {
    expect(DUE_DAYS).toEqual([5, 10, 15, 20, 25]);
    for (const day of DUE_DAYS) expect(isDueDay(day)).toBe(true);
    for (const day of [1, 7, 30, 0, 26, 10.5, '10', null]) expect(isDueDay(day)).toBe(false);
  });
});

describe('normalizeNameKey (CU-01)', () => {
  it('ignora maiúsculas, espaços das pontas e espaços repetidos', () => {
    expect(normalizeNameKey('  Ana  Souza ')).toBe('ana souza');
    expect(normalizeNameKey('ANA SOUZA')).toBe(normalizeNameKey('ana\tsouza'));
  });

  it('trata a mesma letra acentuada em formas Unicode diferentes como igual', () => {
    expect(normalizeNameKey('Jose\u0301')).toBe(normalizeNameKey('Jos\u00e9'));
  });
});

describe('parseRegisterCustomerInput (CU-02 a CU-04)', () => {
  it('devolve o nome sem espaços nas pontas', () => {
    expect(parseRegisterCustomerInput({ ...VALID, name: '  Ana Souza ' })).toEqual({
      name: 'Ana Souza',
      dueDay: 10,
      cardIds: ['card-1'],
    });
  });

  it.each([5, 10, 15, 20, 25])('aceita vencimento %d (US-4.2 #1)', (dueDay) => {
    expect(parseRegisterCustomerInput({ ...VALID, dueDay }).dueDay).toBe(dueDay);
  });

  it.each([1, 7, 30, 0, 10.5])('recusa vencimento %d (US-4.2 #1)', (dueDay) => {
    expect(() => parseRegisterCustomerInput({ ...VALID, dueDay })).toThrow(
      /^dueDay: deve ser 5, 10, 15, 20 ou 25$/,
    );
  });

  it.each([
    ['nome vazio', { ...VALID, name: '   ' }, /^name: /],
    ['nome com 121 caracteres', { ...VALID, name: 'a'.repeat(121) }, /^name: /],
    ['sem cartões', { ...VALID, cardIds: [] }, /^cardIds: deve ter pelo menos um cartão/],
    [
      'cartão repetido',
      { ...VALID, cardIds: ['c', 'c'] },
      /^cardIds: deve ter pelo menos um cartão/,
    ],
    ['cartão vazio', { ...VALID, cardIds: [''] }, /^cardIds: cada cartão/],
    ['cartão com espaço', { ...VALID, cardIds: ['card 1'] }, /^cardIds: cada cartão/],
    ['cartão com controle', { ...VALID, cardIds: ['card\u0001'] }, /^cardIds: cada cartão/],
    ['cartão com 65 caracteres', { ...VALID, cardIds: ['c'.repeat(65)] }, /^cardIds: cada cartão/],
    ['entrada que não é objeto', 'cliente', /^input: /],
    ['vencimento em texto', { ...VALID, dueDay: '10' }, /^dueDay: /],
  ])('recusa %s com RangeError', (_caso, input, message) => {
    expect(() => parseRegisterCustomerInput(input)).toThrow(RangeError);
    expect(() => parseRegisterCustomerInput(input)).toThrow(message);
  });

  it('aceita nome com 120 caracteres e cartão com 64', () => {
    const parsed = parseRegisterCustomerInput({
      ...VALID,
      name: 'a'.repeat(120),
      cardIds: ['c'.repeat(64)],
    });
    expect(parsed.name).toHaveLength(120);
  });
});
