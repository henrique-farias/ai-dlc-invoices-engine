/**
 * Lista de permissão do `Logger` (P9, SH-07). Acrescentar uma chave é uma mudança de código revisada
 * no PR. Nenhuma destas chaves carrega dado pessoal.
 */
export const LOG_ALLOWED_KEYS = [
  'eventName',
  'eventType',
  'outcome',
  'errorName',
  'requestId',
  'traceId',
  'stage',
  'logId',
  'messageId',
  'purchaseId',
  'invoiceId',
  'entryId',
  'customerId',
  'referenceDate',
  'count',
  'entriesCreated',
  'closedCount',
  'failures',
  'durationMs',
] as const;

export type LogKey = (typeof LOG_ALLOWED_KEYS)[number];

export const LOG_ALLOWED_KEY_SET: ReadonlySet<string> = new Set(LOG_ALLOWED_KEYS);

/**
 * Chaves apagadas pelo `redact` do `pino`, a terceira camada (P9). Valem no primeiro e no segundo
 * nível do objeto.
 */
export const LOG_REDACTED_KEYS = [
  'holderName',
  'name',
  'cardId',
  'cardEnding',
  'event',
  'purchase',
  'payload',
  'body',
  'rawBody',
  'authorization',
] as const;

/** Valor que pode ser gravado. Objetos aninhados passam pela mesma lista em execução. */
export type LogValue =
  string | number | boolean | null | readonly LogValue[] | { readonly [key: string]: LogValue };

/** Entrada de log. Chave literal fora da lista não compila (camada 1 do P9). */
export type LogEntry = { readonly [K in LogKey]?: LogValue };
