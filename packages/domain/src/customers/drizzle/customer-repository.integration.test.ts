import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CustomerConflictError } from '../../shared/errors';
import { createUuidV7Generator } from '../../shared/ids';
import { createFixedClock, createSequentialIdGenerator } from '../../shared/testing';
import { describeCustomerRepositoryContract } from '../../shared/testing/customer-repository-contract';
import { startTestDatabase, type TestDatabase } from '../../shared/testing/postgres-container';
import type { Customer } from '../customer';
import { createCustomerService } from '../customer-service';
import type { DueDay } from '../due-day';
import { createDrizzleCustomerRepository } from './customer-repository';
import { createDrizzleCustomerUnitOfWork } from './customer-unit-of-work';

let database: TestDatabase;
let hasInvoices = false;

beforeAll(async () => {
  database = await startTestDatabase();
});

afterAll(async () => {
  await database.stop();
});

function subject() {
  const repository = createDrizzleCustomerRepository(database.db);
  const unitOfWork = createDrizzleCustomerUnitOfWork(database.db, () => ({
    hasInvoices: () => Promise.resolve(hasInvoices),
  }));
  return { repository, unitOfWork };
}

describeCustomerRepositoryContract('Drizzle sobre PostgreSQL 17', async () => {
  await database.truncate();
  return subject();
});

describe('restrições e concorrência no PostgreSQL (NFR-DMB-04, NFR-DMB-05)', () => {
  const NOW = new Date('2027-01-04T15:00:00Z');
  const A: Customer = { id: '018f0000-0000-7000-8000-000000000001', name: 'Ana Souza', dueDay: 10 };

  beforeEach(async () => {
    hasInvoices = false;
    await database.truncate();
  });

  it('o CHECK recusa vencimento fora da lista', async () => {
    const { repository } = subject();
    await expect(
      repository.insert({ ...A, dueDay: 7 as DueDay }, 'ana souza', NOW),
    ).rejects.toThrow();
    await repository.insert(A, 'ana souza', NOW);
    await expect(repository.updateDueDay(A.id, 30 as DueDay, NOW)).rejects.toThrow();
  });

  it('o CHECK recusa nome vazio ou com mais de 120 caracteres', async () => {
    const { repository } = subject();
    await expect(repository.insert({ ...A, name: '' }, 'k1', NOW)).rejects.toThrow();
    await expect(repository.insert({ ...A, name: 'a'.repeat(121) }, 'k2', NOW)).rejects.toThrow();
  });

  it('a falha depois da troca do vencimento desfaz a troca', async () => {
    const { repository, unitOfWork } = subject();
    await repository.insert(A, 'ana souza', NOW);
    await repository.addCards(A.id, ['card-1'], NOW);
    await expect(
      unitOfWork.run(async (scope) => {
        await scope.repository.updateDueDay(A.id, 25, NOW);
        await scope.repository.addCards(A.id, ['card-1'], NOW); // viola a chave primária
      }),
    ).rejects.toThrow();
    await expect(repository.findById(A.id)).resolves.toEqual(A);
  });

  it('a trava FOR UPDATE faz o segundo cadastro do mesmo nome esperar o primeiro', async () => {
    const { repository, unitOfWork } = subject();
    await repository.insert(A, 'ana souza', NOW);
    const order: string[] = [];
    let second: Promise<void> | undefined;
    await unitOfWork.run(async (scope) => {
      await scope.repository.findByNameKey('ana souza', true);
      second = unitOfWork.run(async (other) => {
        const seen = await other.repository.findByNameKey('ana souza', true);
        order.push(`segundo leu ${String(seen?.dueDay)}`);
      });
      await sleep(300);
      await scope.repository.updateDueDay(A.id, 25, NOW);
      order.push('primeiro gravou');
    });
    await second;
    expect(order).toEqual(['primeiro gravou', 'segundo leu 25']);
  });

  it('dois cadastros simultâneos do mesmo nome novo: um cria, o outro falha, e repetir resolve', async () => {
    const { repository, unitOfWork } = subject();
    const service = createCustomerService({
      unitOfWork,
      repository,
      ids: createUuidV7Generator(),
      clock: createFixedClock(NOW),
    });
    const input = { name: 'Ana Souza', dueDay: 10, cardIds: ['card-1'] };
    const results = await Promise.allSettled([
      service.registerCustomer(input),
      service.registerCustomer(input),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    await expect(service.registerCustomer(input)).resolves.toMatchObject({ outcome: 'unchanged' });
  });

  it('com fatura, a troca do vencimento é recusada pela porta ligada à transação', async () => {
    const { repository, unitOfWork } = subject();
    const service = createCustomerService({
      unitOfWork,
      repository,
      ids: createSequentialIdGenerator(),
      clock: createFixedClock(NOW),
    });
    await service.registerCustomer({ name: 'Ana Souza', dueDay: 10, cardIds: ['card-1'] });
    hasInvoices = true;
    await expect(
      service.registerCustomer({ name: 'Ana Souza', dueDay: 15, cardIds: ['card-1'] }),
    ).rejects.toEqual(new CustomerConflictError('due-day-change-with-invoices'));
  });
});
