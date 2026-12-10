import { asc, eq, gt, inArray } from 'drizzle-orm';
import type { Db } from '../../shared/db';
import { cards, customers } from '../../shared/db/schema';
import type { Customer, CustomerCard } from '../customer';
import type { DueDay } from '../due-day';
import type { CustomerReadRepository, CustomerRepository } from '../ports';

const customerColumns = {
  id: customers.id,
  name: customers.name,
  dueDay: customers.dueDay,
};

function toCustomer(row: { id: string; name: string; dueDay: number }): Customer {
  // O CHECK do banco garante o domínio do vencimento (NFR-DMB-04).
  return { id: row.id, name: row.name, dueDay: row.dueDay as DueDay };
}

/**
 * Repositório de `customers` sobre o Drizzle (LC-25). Recebe o banco ou uma transação. Toda consulta
 * é montada pelo Drizzle, com parâmetros.
 */
export function createDrizzleCustomerRepository(
  db: Db,
): CustomerRepository & CustomerReadRepository {
  return {
    findByNameKey: async (nameKey, lock) => {
      const query = db
        .select(customerColumns)
        .from(customers)
        .where(eq(customers.nameKey, nameKey));
      const rows = lock ? await query.for('update') : await query;
      const [row] = rows;
      return row === undefined ? null : toCustomer(row);
    },

    findCardOwners: async (cardIds): Promise<CustomerCard[]> => {
      if (cardIds.length === 0) return [];
      return db
        .select({ cardId: cards.cardId, customerId: cards.customerId })
        .from(cards)
        .where(inArray(cards.cardId, [...cardIds]));
    },

    findByCardId: async (cardId) => {
      const [row] = await db
        .select(customerColumns)
        .from(cards)
        .innerJoin(customers, eq(cards.customerId, customers.id))
        .where(eq(cards.cardId, cardId))
        .limit(1);
      return row === undefined ? null : toCustomer(row);
    },

    insert: async (customer, nameKey, createdAt) => {
      await db.insert(customers).values({
        id: customer.id,
        name: customer.name,
        nameKey,
        dueDay: customer.dueDay,
        createdAt,
        updatedAt: createdAt,
      });
    },

    updateDueDay: async (customerId, dueDay, updatedAt) => {
      await db.update(customers).set({ dueDay, updatedAt }).where(eq(customers.id, customerId));
    },

    addCards: async (customerId, cardIds, createdAt) => {
      if (cardIds.length === 0) return;
      await db.insert(cards).values(cardIds.map((cardId) => ({ cardId, customerId, createdAt })));
    },

    listAfterId: async (afterId, limit) => {
      const rows = await db
        .select(customerColumns)
        .from(customers)
        .where(afterId === undefined ? undefined : gt(customers.id, afterId))
        .orderBy(asc(customers.id))
        .limit(limit);
      return rows.map(toCustomer);
    },

    findById: async (customerId) => {
      const [row] = await db
        .select(customerColumns)
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      return row === undefined ? null : toCustomer(row);
    },
  };
}
