import type { Customer, CustomerCard } from './customer';
import type { DueDay } from './due-day';

/** Porta declarada por `customers` e implementada por `invoices` na U3 (Follow-up 3 = B). */
export interface CustomerInvoicesPort {
  hasInvoices(customerId: string): Promise<boolean>;
}

/** Gravação e leitura usadas pelo cadastro. */
export interface CustomerRepository {
  /** Com `lock`, trava a linha do cliente até o fim da transação (`FOR UPDATE`, P12). */
  findByNameKey(nameKey: string, lock: boolean): Promise<Customer | null>;
  findCardOwners(cardIds: readonly string[]): Promise<CustomerCard[]>;
  findByCardId(cardId: string): Promise<Customer | null>;
  insert(customer: Customer, nameKey: string, createdAt: Date): Promise<void>;
  updateDueDay(customerId: string, dueDay: DueDay, updatedAt: Date): Promise<void>;
  addCards(customerId: string, cardIds: readonly string[], createdAt: Date): Promise<void>;
}

/** Leitura da API de consulta (premissa 4 do plano). */
export interface CustomerReadRepository {
  /** Até `limit` clientes com `id` maior que `afterId`, em ordem crescente de `id`. */
  listAfterId(afterId: string | undefined, limit: number): Promise<Customer[]>;
  findById(customerId: string): Promise<Customer | null>;
}

/** Tudo o que o cadastro usa, ligado à mesma transação. */
export interface CustomerRegistrationScope {
  repository: CustomerRepository;
  invoices: CustomerInvoicesPort;
}

export interface CustomerRegistrationUnitOfWork {
  /** Abre uma transação, entrega o escopo, confirma no fim ou desfaz se o trabalho lançar erro. */
  run<T>(work: (scope: CustomerRegistrationScope) => Promise<T>): Promise<T>;
}
