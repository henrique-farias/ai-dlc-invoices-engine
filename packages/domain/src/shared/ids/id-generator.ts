import { v7 as uuidv7 } from 'uuid';

/** Gerador de identificadores (SH-11). */
export interface IdGenerator {
  newId(): string;
}

/**
 * UUID v7 pelo pacote `uuid`. No mesmo processo, um id gerado depois é sempre maior na comparação
 * de texto, inclusive no mesmo milissegundo (contador monotônico do RFC 9562). Conferido por P-18.
 */
export function createUuidV7Generator(): IdGenerator {
  return { newId: () => uuidv7() };
}

/** Formato canônico de UUID, com hexadecimais minúsculos ou maiúsculos (premissa 7). */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}
