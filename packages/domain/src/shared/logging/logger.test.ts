import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createMemoryLogWriter } from '../testing/memory-log-writer';
import { LOG_ALLOWED_KEYS, LOG_REDACTED_KEYS } from './allowed-keys';
import { buildLogger, createLogger, DEFAULT_DESTINATION } from './create-logger';
import { filterLogEntry, MAX_LOG_STRING_LENGTH, TRUNCATED } from './filter-entry';
import { traceIdFrom, withInvocationContext } from './invocation-context';

const SENTINEL = 'TITULAR-SENTINELA-LGPD';

function setup() {
  const writer = createMemoryLogWriter();
  return { writer, logger: createLogger({ write: writer.write }) };
}

describe('createLogger', () => {
  it('grava uma linha JSON com level, timestamp e as chaves permitidas', () => {
    const { writer, logger } = setup();
    logger.info({ eventName: 'customer-registered', customerId: 'c-1', count: 2 });
    const [entry] = writer.entries();
    expect(entry).toMatchObject({
      level: 'info',
      eventName: 'customer-registered',
      customerId: 'c-1',
      count: 2,
    });
    expect(entry?.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(entry).not.toHaveProperty('pid');
    expect(entry).not.toHaveProperty('hostname');
  });

  it('grava o nível error', () => {
    const { writer, logger } = setup();
    logger.error({ eventName: 'falha', errorName: 'RangeError' });
    expect(writer.entries()[0]).toMatchObject({ level: 'error', errorName: 'RangeError' });
  });

  it('descarta chaves fora da lista e informa só a quantidade', () => {
    const { writer, logger } = setup();
    const event = { eventName: 'x', holderName: SENTINEL, payload: { holderName: SENTINEL } };
    logger.info(event);
    const [line] = writer.lines();
    expect(line).not.toContain(SENTINEL);
    expect(line).not.toContain('holderName');
    expect(JSON.parse(line ?? '{}')).toMatchObject({ eventName: 'x', droppedKeys: 2 });
  });

  it('não compila chave literal fora da lista (camada 1)', () => {
    const { logger } = setup();
    // @ts-expect-error holderName não está em LOG_ALLOWED_KEYS
    logger.info({ holderName: 'x' });
    expect(LOG_ALLOWED_KEYS).not.toContain('holderName');
  });

  it('filtra objetos dentro de listas, como failures', () => {
    const { writer, logger } = setup();
    logger.error({
      eventName: 'closing-finished',
      failures: [{ invoiceId: 'i-1', errorName: 'Error', holderName: SENTINEL }],
    });
    const [entry] = writer.entries();
    expect(entry?.failures).toEqual([{ invoiceId: 'i-1', errorName: 'Error' }]);
    expect(entry?.droppedKeys).toBe(1);
  });

  it('corta textos longos e objetos abaixo do terceiro nível', () => {
    const { writer, logger } = setup();
    logger.info({
      eventName: 'x'.repeat(MAX_LOG_STRING_LENGTH + 10),
      failures: { count: { outcome: { count: 1 } } },
    });
    const [entry] = writer.entries();
    expect(entry?.eventName).toHaveLength(MAX_LOG_STRING_LENGTH);
    expect(entry?.failures).toEqual({ count: { outcome: TRUNCATED } });
  });

  it('não lança erro com referência circular, BigInt, função ou número não finito', () => {
    const { writer, logger } = setup();
    const circular: Record<string, unknown> = { count: 1 };
    circular.failures = circular;
    const weird = { eventName: 'x', count: 10n, outcome: () => 1, durationMs: Infinity };
    expect(() => {
      logger.info({ failures: circular } as never);
      logger.info(weird as never);
    }).not.toThrow();
    const [first, second] = writer.entries();
    expect(first?.failures).toBeDefined();
    expect(second).toMatchObject({ eventName: 'x', durationMs: null, droppedKeys: 2 });
  });

  it('acrescenta campos fixos de base', () => {
    const writer = createMemoryLogWriter();
    createLogger({ write: writer.write, base: { stage: 'dev' } }).info({ eventName: 'x' });
    expect(writer.entries()[0]).toMatchObject({ stage: 'dev', eventName: 'x' });
  });

  it('o logger filho grava o contexto em todas as linhas', () => {
    const { writer, logger } = setup();
    const child = logger.child({ requestId: 'req-1' });
    child.info({ eventName: 'a' });
    child.child({ messageId: 'm-1' }).error({ eventName: 'b' });
    const [a, b] = writer.entries();
    expect(a).toMatchObject({ requestId: 'req-1', eventName: 'a' });
    expect(b).toMatchObject({ requestId: 'req-1', messageId: 'm-1', eventName: 'b' });
  });

  it('com a lista de permissão desligada, o redact ainda apaga as chaves sensíveis (camada 3)', () => {
    const writer = createMemoryLogWriter();
    const passThrough = (entry: Readonly<Record<string, unknown>>) => ({
      value: { ...entry } as never,
      dropped: 0,
    });
    const logger = buildLogger({ write: writer.write }, passThrough);
    const entry = Object.fromEntries(LOG_REDACTED_KEYS.map((key) => [key, SENTINEL]));
    const nested = Object.fromEntries(LOG_REDACTED_KEYS.map((key) => [key, { [key]: SENTINEL }]));
    logger.info(entry);
    logger.info({
      wrapper: Object.fromEntries(LOG_REDACTED_KEYS.map((k) => [k, SENTINEL])),
    } as never);
    logger.info(nested);
    for (const line of writer.lines()) {
      expect(line).not.toContain(SENTINEL);
    }
  });

  it('o destino padrão é a saída padrão com escrita síncrona', () => {
    expect(DEFAULT_DESTINATION).toEqual({ dest: 1, sync: true });
    const cwd = fileURLToPath(new URL('../../..', import.meta.url));
    const script = [
      "import { createLogger } from './src/shared/logging/create-logger.ts';",
      "createLogger().info({ eventName: 'antes-do-exit' });",
      'process.exit(0);',
    ].join('\n');
    const output = execFileSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', script],
      { cwd, encoding: 'utf8' },
    );
    expect(output).toContain('"eventName":"antes-do-exit"');
  });
});

describe('filterLogEntry', () => {
  it('não muda uma entrada só com chaves permitidas', () => {
    expect(filterLogEntry({ eventName: 'x', count: 1, outcome: null })).toEqual({
      value: { eventName: 'x', count: 1, outcome: null },
      dropped: 0,
    });
  });
});

describe('withInvocationContext', () => {
  it('acrescenta requestId e o Root do rastro do X-Ray', () => {
    const { writer, logger } = setup();
    const env = {
      _X_AMZN_TRACE_ID:
        'Root=1-5759e988-bd862e3fe1be46a994272793;Parent=53995c3f42cd8ad8;Sampled=1',
    };
    withInvocationContext(logger, { awsRequestId: 'req-9' }, env).info({ eventName: 'x' });
    expect(writer.entries()[0]).toMatchObject({
      requestId: 'req-9',
      traceId: '1-5759e988-bd862e3fe1be46a994272793',
    });
  });

  it('sem a variável do X-Ray, grava só o requestId e não lança erro', () => {
    const { writer, logger } = setup();
    withInvocationContext(logger, { awsRequestId: 'req-9' }, {}).info({ eventName: 'x' });
    expect(writer.entries()[0]).toMatchObject({ requestId: 'req-9' });
    expect(writer.entries()[0]).not.toHaveProperty('traceId');
  });

  it('ignora cabeçalho sem Root', () => {
    expect(traceIdFrom({ _X_AMZN_TRACE_ID: 'Parent=1;Sampled=0' })).toBeUndefined();
    expect(traceIdFrom({ _X_AMZN_TRACE_ID: 'Root=' })).toBeUndefined();
  });
});
