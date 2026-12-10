import { pino, type DestinationStream, type Logger as PinoLogger } from 'pino';
import { LOG_REDACTED_KEYS, type LogEntry } from './allowed-keys';
import { filterLogEntry, type FilteredEntry } from './filter-entry';

/** Contexto fixado em um `Logger` filho (P10). */
export type LogContext = Pick<LogEntry, 'requestId' | 'traceId' | 'messageId'>;

/** Log estruturado sem dados pessoais (LC-09). */
export interface Logger {
  info(entry: LogEntry): void;
  error(entry: LogEntry): void;
  child(context: LogContext): Logger;
}

export interface CreateLoggerOptions {
  /** Destino das linhas. Padrão: saída padrão, com escrita síncrona (NFR-DMB-07). */
  write?: (line: string) => void;
  /** Campos fixos de todas as linhas. */
  base?: Pick<LogEntry, 'stage'>;
}

type Filter = (entry: Readonly<Record<string, unknown>>) => FilteredEntry;

/** Destino padrão: descritor 1, escrita síncrona, para não perder linhas no congelamento da Lambda. */
export const DEFAULT_DESTINATION = { dest: 1, sync: true } as const;

const REDACT_PATHS = LOG_REDACTED_KEYS.flatMap((key) => [key, `*.${key}`]);

function destinationFor(write: ((line: string) => void) | undefined): DestinationStream {
  if (write === undefined) return pino.destination(DEFAULT_DESTINATION);
  return {
    write: (line: string) => {
      write(line.endsWith('\n') ? line.slice(0, -1) : line);
    },
  };
}

function wrap(target: PinoLogger, filter: Filter): Logger {
  const emit = (level: 'info' | 'error', entry: LogEntry): void => {
    try {
      const { value, dropped } = filter(entry);
      target[level](dropped > 0 ? { ...value, droppedKeys: dropped } : value);
    } catch {
      try {
        target[level]({ eventName: 'log-serialization-failed' });
      } catch {
        // O Logger nunca lança erro (NFR-DMB-06).
      }
    }
  };
  return {
    info: (entry) => {
      emit('info', entry);
    },
    error: (entry) => {
      emit('error', entry);
    },
    child: (context) => wrap(target.child(filter(context).value), filter),
  };
}

/**
 * Monta o `Logger` sobre o `pino`. Exportado para o teste que desliga a lista de permissão e confere
 * a terceira camada. O código de produção usa `createLogger`.
 */
export function buildLogger(options: CreateLoggerOptions, filter: Filter): Logger {
  const target = pino(
    {
      base: options.base === undefined ? null : filter(options.base).value,
      timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    },
    destinationFor(options.write),
  );
  return wrap(target, filter);
}

/** `Logger` com as três camadas do P9. Crie um por Lambda, no escopo do módulo. */
export function createLogger(options: CreateLoggerOptions = {}): Logger {
  return buildLogger(options, filterLogEntry);
}
