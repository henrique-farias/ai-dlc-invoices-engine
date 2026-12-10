import { describe, expect, it, vi } from 'vitest';
import { InvalidCursorError } from '../shared/errors';
import { encodeCursor } from '../shared/pagination';
import { createInMemoryCustomerStore, createSequentialIdGenerator } from '../shared/testing';
import type { Customer } from './customer';
import { createCustomerQueryService } from './customer-query-service';

async function setup(count: number) {
  const store = createInMemoryCustomerStore();
  const ids = createSequentialIdGenerator();
  const customers: Customer[] = [];
  for (let i = 0; i < count; i++) {
    const customer: Customer = { id: ids.newId(), name: `Cliente ${String(i)}`, dueDay: 10 };
    await store.repository.insert(customer, `cliente ${String(i)}`, new Date());
    customers.push(customer);
  }
  return { store, customers, query: createCustomerQueryService({ reader: store.reader }) };
}

describe('listCustomers (CU-14)', () => {
  it('pagina em ordem de id e termina com nextCursor nulo', async () => {
    const { customers, query } = await setup(5);
    const first = await query.listCustomers({ limit: 2 });
    expect(first.items).toEqual(customers.slice(0, 2));
    expect(first.nextCursor).not.toBeNull();
    const second = await query.listCustomers({ limit: 2, cursor: first.nextCursor ?? '' });
    expect(second.items).toEqual(customers.slice(2, 4));
    const third = await query.listCustomers({ limit: 2, cursor: second.nextCursor ?? '' });
    expect(third).toEqual({ items: customers.slice(4), nextCursor: null });
  });

  it('lista vazia e lista que cabe numa página têm nextCursor nulo', async () => {
    expect(await (await setup(0)).query.listCustomers({ limit: 10 })).toEqual({
      items: [],
      nextCursor: null,
    });
    const { query } = await setup(3);
    expect((await query.listCustomers({ limit: 3 })).nextCursor).toBeNull();
  });

  it('aceita cursor com o id em maiúsculas', async () => {
    const { customers, query } = await setup(3);
    const cursor = encodeCursor('customers', { id: customers[0]?.id.toUpperCase() ?? '' });
    expect((await query.listCustomers({ limit: 5, cursor })).items).toEqual(customers.slice(1));
  });

  it.each([
    ['malformado', 'nao-e-cursor!'],
    ['de outra lista', encodeCursor('invoices', { id: '018f0000-0000-7000-8000-000000000001' })],
    ['sem id', encodeCursor('customers', { other: 1 })],
    [
      'com chave extra',
      encodeCursor('customers', { id: '018f0000-0000-7000-8000-000000000001', x: 1 }),
    ],
    ['com id que não é UUID', encodeCursor('customers', { id: 'abc' })],
    ['com id numérico', encodeCursor('customers', { id: 1 })],
  ])('recusa cursor %s com InvalidCursorError', async (_caso, cursor) => {
    const { query } = await setup(1);
    await expect(query.listCustomers({ limit: 1, cursor })).rejects.toBeInstanceOf(
      InvalidCursorError,
    );
  });

  it('recusa limite inválido com RangeError', async () => {
    const { query } = await setup(1);
    await expect(query.listCustomers({ limit: 0 })).rejects.toThrow(RangeError);
  });
});

describe('getCustomer (CU-15)', () => {
  it('devolve o cliente pelo id, também em maiúsculas', async () => {
    const { customers, query } = await setup(2);
    const [first] = customers;
    await expect(query.getCustomer(first?.id ?? '')).resolves.toEqual(first);
    await expect(query.getCustomer(first?.id.toUpperCase() ?? '')).resolves.toEqual(first);
    await expect(query.getCustomer('018f0000-0000-7000-8000-0000000000ff')).resolves.toBeNull();
  });

  it('id fora do formato devolve null sem consultar a leitura', async () => {
    const { store, query } = await setup(1);
    const findById = vi.spyOn(store.reader, 'findById');
    await expect(query.getCustomer('nao-e-uuid')).resolves.toBeNull();
    expect(findById).not.toHaveBeenCalled();
  });
});
