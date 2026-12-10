import { describe, expect, it } from 'vitest';
import { createUuidV7Generator, isUuid } from './id-generator';

describe('createUuidV7Generator', () => {
  it('gera UUID na versão 7', () => {
    const id = createUuidV7Generator().newId();
    expect(isUuid(id)).toBe(true);
    // O 13º dígito hexadecimal é a versão.
    expect(id.charAt(14)).toBe('7');
  });

  it('gera ids crescentes em sequência rápida, no mesmo milissegundo', () => {
    const ids = createUuidV7Generator();
    const generated = Array.from({ length: 1000 }, () => ids.newId());
    const sorted = [...generated].sort();
    expect(generated).toEqual(sorted);
    expect(new Set(generated).size).toBe(generated.length);
  });
});

describe('isUuid', () => {
  it('aceita minúsculas e maiúsculas e recusa outros formatos', () => {
    expect(isUuid('01890a5d-ac96-774b-bcce-b302099a8057')).toBe(true);
    expect(isUuid('01890A5D-AC96-774B-BCCE-B302099A8057')).toBe(true);
    expect(isUuid('01890a5d-ac96-774b-bcce-b302099a805')).toBe(false);
    expect(isUuid('01890a5dac96774bbcceb302099a8057')).toBe(false);
    expect(isUuid(42)).toBe(false);
  });
});
