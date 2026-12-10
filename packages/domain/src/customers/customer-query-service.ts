import { InvalidCursorError } from '../shared/errors';
import { isUuid } from '../shared/ids';
import {
  assertPageRequest,
  decodeCursor,
  encodeCursor,
  type Page,
  type PageRequest,
} from '../shared/pagination';
import type { Customer } from './customer';
import type { CustomerReadRepository } from './ports';

export const CUSTOMERS_CURSOR_KIND = 'customers';

export interface CustomerQueryService {
  /** Clientes em ordem crescente de `id`, que segue a ordem de criação (CU-14). */
  listCustomers(page: PageRequest): Promise<Page<Customer>>;
  /** Cliente pelo id, ou `null`. Id fora do formato de UUID não consulta o banco (CU-15). */
  getCustomer(customerId: string): Promise<Customer | null>;
}

function afterIdFrom(cursor: string | undefined): string | undefined {
  if (cursor === undefined) return undefined;
  const position = decodeCursor(CUSTOMERS_CURSOR_KIND, cursor);
  const keys = Object.keys(position);
  if (keys.length !== 1 || !isUuid(position.id)) throw new InvalidCursorError();
  return position.id.toLowerCase();
}

export function createCustomerQueryService(deps: {
  reader: CustomerReadRepository;
}): CustomerQueryService {
  return {
    listCustomers: async (page) => {
      assertPageRequest(page);
      const afterId = afterIdFrom(page.cursor);
      const rows = await deps.reader.listAfterId(afterId, page.limit + 1);
      const items = rows.slice(0, page.limit);
      const last = items.at(-1);
      const nextCursor =
        rows.length > page.limit && last !== undefined
          ? encodeCursor(CUSTOMERS_CURSOR_KIND, { id: last.id })
          : null;
      return { items, nextCursor };
    },
    getCustomer: async (customerId) =>
      isUuid(customerId) ? deps.reader.findById(customerId.toLowerCase()) : null,
  };
}
