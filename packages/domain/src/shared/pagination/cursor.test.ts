import { describe, expect, it } from 'vitest';
import { InvalidCursorError } from '../errors';
import { decodeCursor, encodeCursor, MAX_CURSOR_LENGTH } from './cursor';
import { assertPageRequest } from './page';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';

function rawCursor(json: string): string {
  return Buffer.from(json, 'utf8').toString('base64url');
}

describe('encodeCursor e decodeCursor', () => {
  it('devolve a posição codificada para a mesma lista', () => {
    const cursor = encodeCursor('customers', { id: ID });
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor('customers', cursor)).toEqual({ id: ID });
  });

  it('aceita posição com texto e número', () => {
    const position = { dueDate: '2027-01-10', seq: 42 };
    expect(decodeCursor('invoices', encodeCursor('invoices', position))).toEqual(position);
  });

  it('recusa cursor de outra lista', () => {
    const cursor = encodeCursor('invoices', { id: ID });
    expect(() => decodeCursor('customers', cursor)).toThrow(InvalidCursorError);
  });

  it.each([
    ['vazio', ''],
    ['fora do alfabeto base64url', 'abc+/='],
    ['JSON inválido', rawCursor('{nao e json')],
    ['JSON que não é objeto', rawCursor('[1,2]')],
    ['sem posição', rawCursor('{"k":"customers"}')],
    ['com chave extra', rawCursor(`{"k":"customers","p":{"id":"${ID}"},"x":1}`)],
    ['posição vazia', rawCursor('{"k":"customers","p":{}}')],
    ['posição com objeto', rawCursor('{"k":"customers","p":{"id":{"a":1}}}')],
    ['posição com __proto__', rawCursor('{"k":"customers","p":{"__proto__":"x"}}')],
    ['acima do tamanho', 'a'.repeat(MAX_CURSOR_LENGTH + 1)],
  ])('recusa cursor %s com InvalidCursorError', (_caso, cursor) => {
    expect(() => decodeCursor('customers', cursor)).toThrow(InvalidCursorError);
  });

  it('recusa codificar posição inválida com RangeError', () => {
    expect(() => encodeCursor('customers', {})).toThrow(RangeError);
    expect(() => encodeCursor('customers', { id: Number.NaN })).toThrow(RangeError);
    expect(() => encodeCursor('', { id: ID })).toThrow(RangeError);
    expect(() => encodeCursor('customers', { id: 'x'.repeat(MAX_CURSOR_LENGTH) })).toThrow(
      RangeError,
    );
  });
});

describe('assertPageRequest', () => {
  it('aceita limite inteiro positivo, com ou sem cursor', () => {
    expect(assertPageRequest({ limit: 1 })).toEqual({ limit: 1 });
    expect(assertPageRequest({ limit: 50, cursor: 'abc' })).toEqual({ limit: 50, cursor: 'abc' });
  });

  it.each([0, -1, 1.5, Number.NaN])('recusa limite %s', (limit) => {
    expect(() => assertPageRequest({ limit })).toThrow(RangeError);
  });

  it('recusa cursor que não é texto', () => {
    expect(() => assertPageRequest({ limit: 1, cursor: 1 as unknown as string })).toThrow(
      RangeError,
    );
  });
});
