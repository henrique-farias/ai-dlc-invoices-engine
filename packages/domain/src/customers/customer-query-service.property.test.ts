import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { createInMemoryCustomerStore, createSequentialIdGenerator } from '../shared/testing';
import { createCustomerQueryService } from './customer-query-service';

// P-17 (invariante): percorrer as páginas devolve cada cliente uma vez, em ordem de id
test.prop([fc.integer({ min: 0, max: 30 }), fc.integer({ min: 1, max: 50 })])(
  'as páginas cobrem todos os clientes, sem repetir, e a última tem nextCursor nulo',
  async (count, limit) => {
    const store = createInMemoryCustomerStore();
    const ids = createSequentialIdGenerator();
    const expected: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = ids.newId();
      await store.repository.insert(
        { id, name: `C${String(i)}`, dueDay: 10 },
        `c${String(i)}`,
        new Date(),
      );
      expected.push(id);
    }
    const query = createCustomerQueryService({ reader: store.reader });
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    for (;;) {
      const page = await query.listCustomers(cursor === undefined ? { limit } : { limit, cursor });
      pages += 1;
      expect(page.items.length).toBeLessThanOrEqual(limit);
      seen.push(...page.items.map((c) => c.id));
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }
    expect(seen).toEqual(expected);
    expect(pages).toBe(Math.max(1, Math.ceil(count / limit)));
  },
);
