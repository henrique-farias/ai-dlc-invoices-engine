import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { InvalidCursorError } from '../errors';
import { cursorKindArb, cursorPositionArb } from '../testing/generators';
import { decodeCursor, encodeCursor } from './cursor';

// P-09 (round-trip)
test.prop([cursorKindArb(), cursorPositionArb()])(
  'decodificar o cursor codificado devolve a mesma posição',
  (kind, position) => {
    expect(decodeCursor(kind, encodeCursor(kind, position))).toEqual(position);
  },
);

function decodeError(kind: string, cursor: string): unknown {
  try {
    decodeCursor(kind, cursor);
    return undefined;
  } catch (error) {
    return error;
  }
}

// P-10 (invariante): texto qualquer nunca causa erro diferente de InvalidCursorError
test.prop([cursorKindArb(), fc.string({ maxLength: 600 })])(
  'texto qualquer só falha com InvalidCursorError',
  (kind, text) => {
    const error = decodeError(kind, text);
    if (error !== undefined) expect(error).toBeInstanceOf(InvalidCursorError);
  },
);

test.prop([cursorKindArb(), fc.base64String({ maxLength: 600 })])(
  'texto no alfabeto do base64 só falha com InvalidCursorError',
  (kind, text) => {
    const error = decodeError(kind, text.replace(/=+$/, ''));
    if (error !== undefined) expect(error).toBeInstanceOf(InvalidCursorError);
  },
);

test.prop([cursorKindArb(), cursorKindArb(), cursorPositionArb()])(
  'cursor válido lido como outra lista falha com InvalidCursorError',
  (kind, other, position) => {
    fc.pre(kind !== other);
    expect(decodeError(other, encodeCursor(kind, position))).toBeInstanceOf(InvalidCursorError);
  },
);
