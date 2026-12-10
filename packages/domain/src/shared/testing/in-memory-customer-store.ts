import type { Customer, CustomerCard } from '../../customers/customer';
import type {
  CustomerInvoicesPort,
  CustomerReadRepository,
  CustomerRegistrationUnitOfWork,
  CustomerRepository,
} from '../../customers/ports';

interface CustomerRow {
  customer: Customer;
  nameKey: string;
  createdAt: Date;
  updatedAt: Date;
}

interface CardRow {
  customerId: string;
  createdAt: Date;
}

interface State {
  customers: Map<string, CustomerRow>;
  cards: Map<string, CardRow>;
}

/** Fotografia ordenada do estado, para comparar nos testes. */
export interface CustomerStoreSnapshot {
  customers: Customer[];
  cards: CustomerCard[];
}

export interface InMemoryCustomerStore {
  repository: CustomerRepository;
  reader: CustomerReadRepository;
  unitOfWork: CustomerRegistrationUnitOfWork;
  invoices: CustomerInvoicesPort;
  /** Troca a resposta de `hasInvoices`. */
  setHasInvoices(hasInvoices: (customerId: string) => boolean): void;
  snapshot(): CustomerStoreSnapshot;
}

/** Erro que imita uma violação de restrição do banco (UNIQUE, chave primária). */
export class InMemoryConstraintError extends Error {
  override readonly name = 'InMemoryConstraintError';
}

function cloneState(state: State): State {
  return {
    customers: new Map([...state.customers].map(([id, row]) => [id, { ...row }])),
    cards: new Map([...state.cards].map(([id, row]) => [id, { ...row }])),
  };
}

/**
 * Repositório, leitura e unidade de trabalho de `customers` em memória (P14). Repete as restrições
 * do banco (NFR-DMB-04) e desfaz o estado quando o trabalho da transação lança erro (CU-12).
 */
export function createInMemoryCustomerStore(
  options: { hasInvoices?: (customerId: string) => boolean } = {},
): InMemoryCustomerStore {
  let state: State = { customers: new Map(), cards: new Map() };
  let hasInvoices = options.hasInvoices ?? (() => false);

  const repository: CustomerRepository = {
    findByNameKey: (nameKey) => {
      const row = [...state.customers.values()].find((r) => r.nameKey === nameKey);
      return Promise.resolve(row === undefined ? null : { ...row.customer });
    },
    findCardOwners: (cardIds) =>
      Promise.resolve(
        cardIds.flatMap((cardId) => {
          const row = state.cards.get(cardId);
          return row === undefined ? [] : [{ cardId, customerId: row.customerId }];
        }),
      ),
    findByCardId: (cardId) => {
      const card = state.cards.get(cardId);
      const row = card === undefined ? undefined : state.customers.get(card.customerId);
      return Promise.resolve(row === undefined ? null : { ...row.customer });
    },
    insert: (customer, nameKey, createdAt) => {
      if (state.customers.has(customer.id)) {
        return Promise.reject(new InMemoryConstraintError('customers_pkey'));
      }
      if ([...state.customers.values()].some((r) => r.nameKey === nameKey)) {
        return Promise.reject(new InMemoryConstraintError('customers_name_key_unique'));
      }
      state.customers.set(customer.id, {
        customer: { ...customer },
        nameKey,
        createdAt,
        updatedAt: createdAt,
      });
      return Promise.resolve();
    },
    updateDueDay: (customerId, dueDay, updatedAt) => {
      const row = state.customers.get(customerId);
      if (row !== undefined) {
        state.customers.set(customerId, {
          ...row,
          customer: { ...row.customer, dueDay },
          updatedAt,
        });
      }
      return Promise.resolve();
    },
    addCards: (customerId, cardIds, createdAt) => {
      if (!state.customers.has(customerId)) {
        return Promise.reject(new InMemoryConstraintError('cards_customer_id_fkey'));
      }
      if (cardIds.some((cardId) => state.cards.has(cardId))) {
        return Promise.reject(new InMemoryConstraintError('cards_pkey'));
      }
      for (const cardId of cardIds) state.cards.set(cardId, { customerId, createdAt });
      return Promise.resolve();
    },
  };

  const reader: CustomerReadRepository = {
    listAfterId: (afterId, limit) =>
      Promise.resolve(
        [...state.customers.values()]
          .map((row) => row.customer)
          .filter((customer) => afterId === undefined || customer.id > afterId)
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .slice(0, limit)
          .map((customer) => ({ ...customer })),
      ),
    findById: (customerId) => {
      const row = state.customers.get(customerId);
      return Promise.resolve(row === undefined ? null : { ...row.customer });
    },
  };

  const invoices: CustomerInvoicesPort = {
    hasInvoices: (customerId) => Promise.resolve(hasInvoices(customerId)),
  };

  const unitOfWork: CustomerRegistrationUnitOfWork = {
    run: async (work) => {
      const before = cloneState(state);
      try {
        return await work({ repository, invoices });
      } catch (error) {
        state = before;
        throw error;
      }
    },
  };

  return {
    repository,
    reader,
    unitOfWork,
    invoices,
    setHasInvoices: (fn) => {
      hasInvoices = fn;
    },
    snapshot: () => ({
      customers: [...state.customers.values()]
        .map((row) => ({ ...row.customer }))
        .sort((a, b) => (a.id < b.id ? -1 : 1)),
      cards: [...state.cards]
        .map(([cardId, row]) => ({ cardId, customerId: row.customerId }))
        .sort((a, b) => (a.cardId < b.cardId ? -1 : 1)),
    }),
  };
}
