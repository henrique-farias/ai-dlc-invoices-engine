import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import {
  allowedLogKeyArb,
  logPrimitiveArb,
  logTreeArb,
  PII_SENTINEL,
  type LogTree,
} from '../testing/generators';
import { createMemoryLogWriter } from '../testing/memory-log-writer';
import { LOG_ALLOWED_KEY_SET } from './allowed-keys';
import { createLogger } from './create-logger';
import { MAX_LOG_DEPTH } from './filter-entry';

/** Modelo da contagem de SH-07: chaves proibidas até o terceiro nível, sem descer nas proibidas. */
function expectedDropped(tree: LogTree, depth = 1): number {
  let total = 0;
  for (const [key, value] of Object.entries(tree)) {
    if (!LOG_ALLOWED_KEY_SET.has(key)) total += 1;
    else if (typeof value === 'object' && value !== null && depth < MAX_LOG_DEPTH) {
      total += expectedDropped(value, depth + 1);
    }
  }
  return total;
}

// P-12 (invariante): a sentinela nunca aparece, e droppedKeys segue o modelo
test.prop([logTreeArb()])('nenhuma linha contém valor de chave proibida', (tree) => {
  const writer = createMemoryLogWriter();
  createLogger({ write: writer.write }).info(tree);
  const [line] = writer.lines();
  expect(line).toBeDefined();
  expect(line).not.toContain(PII_SENTINEL);
  const parsed = JSON.parse(line ?? '{}') as Record<string, unknown>;
  const dropped = expectedDropped(tree);
  if (dropped === 0) expect(parsed).not.toHaveProperty('droppedKeys');
  else expect(parsed.droppedKeys).toBe(dropped);
});

const allowedEntryArb = fc
  .array(
    fc.tuple(
      allowedLogKeyArb(),
      fc.oneof(
        logPrimitiveArb(),
        fc.dictionary(allowedLogKeyArb(), logPrimitiveArb(), { maxKeys: 3 }),
      ),
    ),
    { maxLength: 6 },
  )
  .map((pairs) => Object.fromEntries(pairs));

// P-13 (round-trip): entrada só com chaves permitidas volta igual
test.prop([allowedEntryArb])(
  'JSON.parse da linha sem level e timestamp é igual à entrada',
  (entry) => {
    const writer = createMemoryLogWriter();
    createLogger({ write: writer.write }).info(entry);
    const { level, timestamp, ...rest } = JSON.parse(writer.lines()[0] ?? '{}') as Record<
      string,
      unknown
    >;
    expect(level).toBe('info');
    expect(typeof timestamp).toBe('string');
    expect(rest).toEqual(entry);
  },
);
