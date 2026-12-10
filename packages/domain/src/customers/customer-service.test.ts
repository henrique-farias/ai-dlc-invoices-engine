import { describe, expect, it, vi } from 'vitest';
import { CustomerConflictError } from '../shared/errors';
import {
  createFixedClock,
  createInMemoryCustomerStore,
  createSequentialIdGenerator,
} from '../shared/testing';
import { createCustomerService } from './customer-service';

function setup(hasInvoices = false) {
  const store = createInMemoryCustomerStore({ hasInvoices: () => hasInvoices });
  const service = createCustomerService({
    unitOfWork: store.unitOfWork,
    repository: store.repository,
    ids: createSequentialIdGenerator(),
    clock: createFixedClock(),
  });
  return { store, service };
}

const ANA = { name: 'Ana Souza', dueDay: 10, cardIds: ['card-1'] };
const FIRST_ID = '018f0000-0000-7000-8000-000000000001';

describe('registerCustomer', () => {
  it('cadastra cliente novo com os cartões (CU-05)', async () => {
    const { store, service } = setup();
    await expect(
      service.registerCustomer({ ...ANA, cardIds: ['card-1', 'card-2'] }),
    ).resolves.toEqual({
      customer: { id: FIRST_ID, name: 'Ana Souza', dueDay: 10 },
      outcome: 'created',
    });
    expect(store.snapshot().cards).toEqual([
      { cardId: 'card-1', customerId: FIRST_ID },
      { cardId: 'card-2', customerId: FIRST_ID },
    ]);
  });

  it('a mesma entrada de novo devolve unchanged e não muda nada (CU-09)', async () => {
    const { store, service } = setup();
    await service.registerCustomer(ANA);
    const before = store.snapshot();
    await expect(service.registerCustomer(ANA)).resolves.toMatchObject({ outcome: 'unchanged' });
    expect(store.snapshot()).toEqual(before);
  });

  it('nome com outras maiúsculas e espaços é o mesmo cliente, e o nome gravado não muda (CU-01, CU-02)', async () => {
    const { store, service } = setup();
    await service.registerCustomer(ANA);
    const result = await service.registerCustomer({ ...ANA, name: '  ana   SOUZA ' });
    expect(result).toEqual({
      customer: { id: FIRST_ID, name: 'Ana Souza', dueDay: 10 },
      outcome: 'unchanged',
    });
    expect(store.snapshot().customers).toHaveLength(1);
  });

  it('acrescenta cartões novos e mantém os que não vieram na lista (CU-06)', async () => {
    const { store, service } = setup();
    await service.registerCustomer({ ...ANA, cardIds: ['card-1', 'card-2'] });
    await expect(service.registerCustomer({ ...ANA, cardIds: ['card-3'] })).resolves.toMatchObject({
      outcome: 'updated',
    });
    expect(store.snapshot().cards.map((c) => c.cardId)).toEqual(['card-1', 'card-2', 'card-3']);
  });

  it('troca o vencimento quando o cliente não tem fatura (CU-08)', async () => {
    const { store, service } = setup(false);
    await service.registerCustomer(ANA);
    await expect(service.registerCustomer({ ...ANA, dueDay: 25 })).resolves.toEqual({
      customer: { id: FIRST_ID, name: 'Ana Souza', dueDay: 25 },
      outcome: 'updated',
    });
    expect(store.snapshot().customers[0]?.dueDay).toBe(25);
  });

  it('recusa trocar o vencimento quando o cliente já tem fatura e não grava nada (CU-08)', async () => {
    const { store, service } = setup(true);
    await service.registerCustomer(ANA);
    const before = store.snapshot();
    const attempt = service.registerCustomer({ ...ANA, dueDay: 25, cardIds: ['card-1', 'card-9'] });
    await expect(attempt).rejects.toEqual(
      new CustomerConflictError('due-day-change-with-invoices'),
    );
    expect(store.snapshot()).toEqual(before);
  });

  it('com fatura e o mesmo vencimento, ainda acrescenta cartões', async () => {
    const { service } = setup(true);
    await service.registerCustomer(ANA);
    await expect(service.registerCustomer({ ...ANA, cardIds: ['card-2'] })).resolves.toMatchObject({
      outcome: 'updated',
    });
  });

  it('recusa cartão de outro cliente, para cliente novo ou existente, sem gravar nada (CU-07)', async () => {
    const { store, service } = setup();
    await service.registerCustomer(ANA);
    await service.registerCustomer({ name: 'Bruno Lima', dueDay: 5, cardIds: ['card-2'] });
    const before = store.snapshot();
    const conflict = new CustomerConflictError('card-owned-by-other-customer');
    await expect(
      service.registerCustomer({ name: 'Carla Dias', dueDay: 5, cardIds: ['card-3', 'card-1'] }),
    ).rejects.toEqual(conflict);
    await expect(service.registerCustomer({ ...ANA, cardIds: ['card-2'] })).rejects.toEqual(
      conflict,
    );
    expect(store.snapshot()).toEqual(before);
  });

  it('entrada inválida lança RangeError sem abrir a transação', async () => {
    const { store, service } = setup();
    const run = vi.spyOn(store.unitOfWork, 'run');
    await expect(service.registerCustomer({ ...ANA, dueDay: 7 })).rejects.toThrow(RangeError);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('findByCardId (CU-13)', () => {
  it('devolve o dono do cartão, comparando o cardId exatamente', async () => {
    const { service } = setup();
    await service.registerCustomer(ANA);
    await expect(service.findByCardId('card-1')).resolves.toEqual({
      id: FIRST_ID,
      name: 'Ana Souza',
      dueDay: 10,
    });
    await expect(service.findByCardId('CARD-1')).resolves.toBeNull();
    await expect(service.findByCardId('card-404')).resolves.toBeNull();
  });
});
