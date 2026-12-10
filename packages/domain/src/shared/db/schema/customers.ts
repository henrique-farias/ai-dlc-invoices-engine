import { sql } from 'drizzle-orm';
import { check, index, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/*
 * Tabelas do módulo `customers` (U2, LC-21). Ficam em `shared/db` porque o `Schema` da U1 é montado
 * aqui e o `shared` não importa módulos (P15). Só o código de `customers` lê e grava nelas.
 * As restrições repetem as regras do cadastro no banco (NFR-DMB-04).
 */

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull().unique('customers_name_key_unique'),
    dueDay: smallint('due_day').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check('customers_due_day_check', sql`${table.dueDay} IN (5, 10, 15, 20, 25)`),
    check('customers_name_length_check', sql`char_length(${table.name}) BETWEEN 1 AND 120`),
  ],
);

export const cards = pgTable(
  'cards',
  {
    cardId: text('card_id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('cards_customer_id_idx').on(table.customerId)],
);
