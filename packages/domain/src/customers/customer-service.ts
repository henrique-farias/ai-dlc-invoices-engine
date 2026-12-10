import { CustomerConflictError } from '../shared/errors';
import type { IdGenerator } from '../shared/ids';
import type { Clock } from '../shared/time';
import type { Customer, RegisterCustomerInput, RegisterCustomerResult } from './customer';
import { normalizeNameKey } from './name-key';
import type { CustomerRegistrationUnitOfWork, CustomerRepository } from './ports';
import { parseRegisterCustomerInput } from './register-customer-input';

export interface CustomerService {
  /** Upsert pelo nome normalizado (CU-05 a CU-09). `RangeError` ou `CustomerConflictError`. */
  registerCustomer(input: RegisterCustomerInput): Promise<RegisterCustomerResult>;
  /** Cliente dono do cartão, ou `null` (CU-13). */
  findByCardId(cardId: string): Promise<Customer | null>;
}

export interface CustomerServiceDeps {
  unitOfWork: CustomerRegistrationUnitOfWork;
  /** Leitura fora de transação (`findByCardId`). */
  repository: Pick<CustomerRepository, 'findByCardId'>;
  ids: IdGenerator;
  clock: Clock;
}

export function createCustomerService(deps: CustomerServiceDeps): CustomerService {
  const registerCustomer = async (
    input: RegisterCustomerInput,
  ): Promise<RegisterCustomerResult> => {
    // Entrada inválida falha antes de abrir a transação.
    const { name, dueDay, cardIds } = parseRegisterCustomerInput(input);
    const nameKey = normalizeNameKey(name);

    return deps.unitOfWork.run(async ({ repository, invoices }) => {
      const existing = await repository.findByNameKey(nameKey, true);
      const owners = await repository.findCardOwners(cardIds);
      if (owners.some((owner) => owner.customerId !== existing?.id)) {
        throw new CustomerConflictError('card-owned-by-other-customer');
      }
      const now = deps.clock.now();

      if (existing === null) {
        const customer: Customer = { id: deps.ids.newId(), name, dueDay };
        await repository.insert(customer, nameKey, now);
        await repository.addCards(customer.id, cardIds, now);
        return { customer, outcome: 'created' };
      }

      let changed = false;
      if (dueDay !== existing.dueDay) {
        if (await invoices.hasInvoices(existing.id)) {
          throw new CustomerConflictError('due-day-change-with-invoices');
        }
        await repository.updateDueDay(existing.id, dueDay, now);
        changed = true;
      }

      const owned = new Set(owners.map((owner) => owner.cardId));
      const newCards = cardIds.filter((cardId) => !owned.has(cardId));
      if (newCards.length > 0) {
        await repository.addCards(existing.id, newCards, now);
        changed = true;
      }

      // O nome devolvido é sempre o gravado (CU-02).
      return { customer: { ...existing, dueDay }, outcome: changed ? 'updated' : 'unchanged' };
    });
  };

  return {
    registerCustomer,
    findByCardId: (cardId) => deps.repository.findByCardId(cardId),
  };
}
