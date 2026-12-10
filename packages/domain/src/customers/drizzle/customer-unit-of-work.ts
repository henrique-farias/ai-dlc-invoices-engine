import type { Db } from '../../shared/db';
import type { CustomerInvoicesPort, CustomerRegistrationUnitOfWork } from '../ports';
import { createDrizzleCustomerRepository } from './customer-repository';

/**
 * Unidade de trabalho do cadastro com `db.transaction` (P12). O repositório e a porta de faturas
 * usam a mesma transação. A implementação da porta vem da U3, pela fábrica recebida no composition
 * root.
 */
export function createDrizzleCustomerUnitOfWork(
  db: Db,
  invoicesFactory: (tx: Db) => CustomerInvoicesPort,
): CustomerRegistrationUnitOfWork {
  return {
    run: (work) =>
      db.transaction((tx) =>
        work({ repository: createDrizzleCustomerRepository(tx), invoices: invoicesFactory(tx) }),
      ),
  };
}
