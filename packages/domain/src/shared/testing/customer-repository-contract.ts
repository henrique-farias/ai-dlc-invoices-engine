import { beforeEach, describe, expect, it } from 'vitest';
import type { Customer } from '../../customers/customer';
import { createCustomerService } from '../../customers/customer-service';
import type {
  CustomerReadRepository,
  CustomerRegistrationUnitOfWork,
  CustomerRepository,
} from '../../customers/ports';
import { createFixedClock } from './fixed-clock';
import { createSequentialIdGenerator } from './sequential-id-generator';

/** Implementação sob teste do contrato. */
export interface CustomerRepositoryUnderTest {
  repository: CustomerRepository & CustomerReadRepository;
  unitOfWork: CustomerRegistrationUnitOfWork;
}

const NOW = new Date('2027-01-04T15:00:00Z');
const A: Customer = { id: '018f0000-0000-7000-8000-000000000001', name: 'Ana Souza', dueDay: 10 };
const B: Customer = { id: '018f0000-0000-7000-8000-000000000002', name: 'Bruno Lima', dueDay: 5 };
const C: Customer = { id: '018f0000-0000-7000-8000-000000000003', name: 'Carla Dias', dueDay: 25 };

/**
 * Teste de contrato (P14, PBT-10): os mesmos exemplos rodam contra o repositório em memória
 * (`pnpm test`) e contra o do Drizzle (`pnpm test:integration`), para os dois se comportarem igual.
 */
export function describeCustomerRepositoryContract(
  label: string,
  setup: () => Promise<CustomerRepositoryUnderTest>,
): void {
  describe(`contrato do repositório de customers (${label})`, () => {
    let subject: CustomerRepositoryUnderTest;

    beforeEach(async () => {
      subject = await setup();
    });

    const seed = async (...list: Customer[]): Promise<void> => {
      for (const customer of list) {
        await subject.repository.insert(customer, customer.name.toLowerCase(), NOW);
      }
    };

    it('insere e encontra pelo nameKey, com e sem trava', async () => {
      await seed(A);
      await expect(subject.repository.findByNameKey('ana souza', false)).resolves.toEqual(A);
      await expect(
        subject.unitOfWork.run(({ repository }) => repository.findByNameKey('ana souza', true)),
      ).resolves.toEqual(A);
      await expect(subject.repository.findByNameKey('outra', false)).resolves.toBeNull();
    });

    it('acrescenta cartões e encontra os donos só dos cartões existentes', async () => {
      await seed(A, B);
      await subject.repository.addCards(A.id, ['card-1', 'card-2'], NOW);
      await subject.repository.addCards(B.id, ['card-3'], NOW);
      await subject.repository.addCards(B.id, [], NOW);
      const owners = await subject.repository.findCardOwners(['card-3', 'card-1', 'card-404']);
      expect([...owners].sort((x, y) => (x.cardId < y.cardId ? -1 : 1))).toEqual([
        { cardId: 'card-1', customerId: A.id },
        { cardId: 'card-3', customerId: B.id },
      ]);
      await expect(subject.repository.findCardOwners([])).resolves.toEqual([]);
    });

    it('encontra o cliente pelo cartão, comparando exatamente', async () => {
      await seed(A);
      await subject.repository.addCards(A.id, ['card-1'], NOW);
      await expect(subject.repository.findByCardId('card-1')).resolves.toEqual(A);
      await expect(subject.repository.findByCardId('CARD-1')).resolves.toBeNull();
    });

    it('troca o vencimento', async () => {
      await seed(A);
      await subject.repository.updateDueDay(A.id, 20, NOW);
      await expect(subject.repository.findById(A.id)).resolves.toEqual({ ...A, dueDay: 20 });
    });

    it('lista em ordem de id, a partir do id informado, até o limite', async () => {
      await seed(C, A, B);
      await expect(subject.repository.listAfterId(undefined, 10)).resolves.toEqual([A, B, C]);
      await expect(subject.repository.listAfterId(A.id, 1)).resolves.toEqual([B]);
      await expect(subject.repository.listAfterId(C.id, 10)).resolves.toEqual([]);
      await expect(subject.repository.findById(B.id)).resolves.toEqual(B);
      await expect(
        subject.repository.findById('018f0000-0000-7000-8000-0000000000ff'),
      ).resolves.toBeNull();
    });

    it('recusa nameKey repetido, cartão repetido e cartão de cliente inexistente', async () => {
      await seed(A);
      await expect(subject.repository.insert(B, 'ana souza', NOW)).rejects.toThrow();
      await subject.repository.addCards(A.id, ['card-1'], NOW);
      await expect(subject.repository.addCards(A.id, ['card-1'], NOW)).rejects.toThrow();
      await expect(subject.repository.addCards(B.id, ['card-9'], NOW)).rejects.toThrow();
    });

    it('desfaz a transação quando o trabalho lança erro', async () => {
      await expect(
        subject.unitOfWork.run(async ({ repository }) => {
          await repository.insert(A, 'ana souza', NOW);
          await repository.addCards(A.id, ['card-1'], NOW);
          throw new Error('falha no meio');
        }),
      ).rejects.toThrow('falha no meio');
      await expect(subject.repository.findById(A.id)).resolves.toBeNull();
      await expect(subject.repository.findByCardId('card-1')).resolves.toBeNull();
    });

    it('o cadastro completo cria e depois devolve unchanged', async () => {
      const service = createCustomerService({
        unitOfWork: subject.unitOfWork,
        repository: subject.repository,
        ids: createSequentialIdGenerator(),
        clock: createFixedClock(NOW),
      });
      const input = { name: 'Ana Souza', dueDay: 10, cardIds: ['card-1', 'card-2'] };
      await expect(service.registerCustomer(input)).resolves.toMatchObject({ outcome: 'created' });
      await expect(
        service.registerCustomer({ ...input, name: 'ANA  souza' }),
      ).resolves.toMatchObject({
        outcome: 'unchanged',
        customer: { name: 'Ana Souza' },
      });
      await expect(service.findByCardId('card-2')).resolves.toMatchObject({ name: 'Ana Souza' });
    });
  });
}
