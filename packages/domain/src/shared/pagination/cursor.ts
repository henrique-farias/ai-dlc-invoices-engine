import { InvalidCursorError } from '../errors';

/** Posição da leitura guardada no cursor (por exemplo `{ id }` do último item). */
export type CursorPosition = Record<string, string | number>;

/** Lista a que o cursor pertence. A U3 acrescenta os seus tipos. */
export type CursorKind = 'customers' | (string & {});

/** Tamanho máximo do cursor (SH-04). */
export const MAX_CURSOR_LENGTH = 512;

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositionValue(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

/** Posição válida: pelo menos uma chave, valores `string` ou `number` finito. */
function toPosition(value: unknown): CursorPosition | null {
  if (!isPlainObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length === 0) return null;
  const position: CursorPosition = {};
  for (const [key, item] of entries) {
    if (FORBIDDEN_KEYS.has(key) || !isPositionValue(item)) return null;
    Object.defineProperty(position, key, { value: item, enumerable: true, writable: true });
  }
  return position;
}

/**
 * Codifica a posição em base64url, sem preenchimento, com o tipo da lista (SH-04, Q9 = A).
 * Posição inválida é erro de programação: `RangeError`.
 */
export function encodeCursor(kind: CursorKind, position: CursorPosition): string {
  if (kind === '') {
    throw new RangeError('kind: deve ser um texto não vazio');
  }
  const checked = toPosition(position);
  if (checked === null) {
    throw new RangeError('position: deve ter pelo menos uma chave com texto ou número finito');
  }
  const cursor = Buffer.from(JSON.stringify({ k: kind, p: checked }), 'utf8').toString('base64url');
  if (cursor.length > MAX_CURSOR_LENGTH) {
    throw new RangeError(`position: o cursor passaria de ${String(MAX_CURSOR_LENGTH)} caracteres`);
  }
  return cursor;
}

/**
 * Decodifica o cursor de uma lista. Qualquer falha (tamanho, alfabeto, JSON, tipo de lista,
 * posição) lança `InvalidCursorError`, e nenhum outro erro escapa (SH-05).
 */
export function decodeCursor(kind: CursorKind, cursor: string): CursorPosition {
  if (
    typeof cursor !== 'string' ||
    cursor.length === 0 ||
    cursor.length > MAX_CURSOR_LENGTH ||
    !BASE64URL_PATTERN.test(cursor)
  ) {
    throw new InvalidCursorError();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidCursorError();
  }
  if (!isPlainObject(parsed)) throw new InvalidCursorError();
  const keys = Object.keys(parsed);
  if (keys.length !== 2 || parsed.k !== kind) throw new InvalidCursorError();
  const position = toPosition(parsed.p);
  if (position === null) throw new InvalidCursorError();
  return position;
}
