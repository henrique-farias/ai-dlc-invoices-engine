import { describe, expect, it } from 'vitest';
import { toCaptureDate } from './capture-date';

describe('toCaptureDate (S29, S31)', () => {
  it.each([
    ['2026-12-20T15:00:00Z', '2026-12-20'],
    ['2027-01-04T01:30:00Z', '2027-01-03'],
    ['2027-01-04T02:59:59Z', '2027-01-03'],
    ['2027-01-04T03:00:00Z', '2027-01-04'],
    ['2027-01-04T03:00:00', '2027-01-04'],
    ['2024-01-31T20:58:37.426405+00:00', '2024-01-31'],
    ['2027-01-04T00:30-03:00', '2027-01-04'],
    ['2027-01-03T23:30:00.5-03:00', '2027-01-03'],
    ['2027-01-04T10:00+09:00', '2027-01-03'],
  ])('%s vira %s', (createdAt, expected) => {
    expect(toCaptureDate(createdAt)).toBe(expected);
  });

  it.each([
    ['data sem hora', '2027-01-04'],
    ['texto qualquer', 'ontem'],
    ['data inexistente', '2027-02-30T10:00:00Z'],
    ['hora 25', '2027-01-04T25:00Z'],
    ['minuto 60', '2027-01-04T10:60Z'],
    ['segundo 60', '2027-01-04T10:00:60Z'],
    ['fuso com hora 24', '2027-01-04T10:00+24:00'],
    ['fuso com minuto 60', '2027-01-04T10:00+10:60'],
    ['fração sem dígitos', '2027-01-04T10:00:00.Z'],
    ['espaço no lugar do T', '2027-01-04 10:00:00Z'],
    ['resultado antes de 1970', '1970-01-01T01:00:00Z'],
    ['texto com mais de 64 caracteres', `2027-01-04T10:00:00.${'1'.repeat(60)}Z`],
  ])('recusa %s com RangeError sem o valor', (_caso, createdAt) => {
    expect(() => toCaptureDate(createdAt)).toThrow(
      /^createdAt: deve ser (um instante ISO 8601 válido|uma data válida no formato AAAA-MM-DD)$/,
    );
  });

  it('recusa valor que não é texto', () => {
    expect(() => toCaptureDate(20270104 as unknown as string)).toThrow(RangeError);
  });
});
