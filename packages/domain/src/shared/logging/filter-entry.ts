import { LOG_ALLOWED_KEY_SET, type LogValue } from './allowed-keys';

/** Profundidade máxima: chaves no primeiro, segundo e terceiro nível (SH-09). */
export const MAX_LOG_DEPTH = 3;
/** Tamanho máximo de texto gravado (SH-09). */
export const MAX_LOG_STRING_LENGTH = 256;
/** Valor gravado no lugar de um objeto ou lista abaixo do terceiro nível. */
export const TRUNCATED = '[TRUNCATED]';

export interface FilteredEntry {
  value: Record<string, LogValue>;
  /** Quantidade de chaves descartadas por estarem fora da lista ou com valor não gravável. */
  dropped: number;
}

interface Counter {
  dropped: number;
}

function filterValue(value: unknown, depth: number, counter: Counter): LogValue | undefined {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.slice(0, MAX_LOG_STRING_LENGTH);
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) {
    if (depth >= MAX_LOG_DEPTH) return TRUNCATED;
    const items: LogValue[] = [];
    for (const item of value as unknown[]) {
      const filtered = filterValue(item, depth + 1, counter);
      if (filtered !== undefined) items.push(filtered);
    }
    return items;
  }
  if (typeof value === 'object') {
    if (depth >= MAX_LOG_DEPTH) return TRUNCATED;
    return filterObject(value as Record<string, unknown>, depth + 1, counter);
  }
  // bigint, function, symbol e undefined não são gravados.
  return undefined;
}

function filterObject(
  source: Record<string, unknown>,
  depth: number,
  counter: Counter,
): Record<string, LogValue> {
  const result: Record<string, LogValue> = {};
  for (const [key, item] of Object.entries(source)) {
    if (!LOG_ALLOWED_KEY_SET.has(key)) {
      counter.dropped += 1;
      continue;
    }
    const filtered = filterValue(item, depth, counter);
    if (filtered === undefined) {
      counter.dropped += 1;
      continue;
    }
    Object.defineProperty(result, key, { value: filtered, enumerable: true, writable: true });
  }
  return result;
}

/**
 * Segunda camada do P9: mantém só as chaves da lista, em qualquer nível até o terceiro, corta textos
 * longos e conta o que foi descartado. Nunca lança erro, nem com referência circular.
 */
export function filterLogEntry(entry: Readonly<Record<string, unknown>>): FilteredEntry {
  const counter: Counter = { dropped: 0 };
  const value = filterObject(entry, 1, counter);
  return { value, dropped: counter.dropped };
}
