import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import type { Db } from '../db';
import * as schema from '../db/schema';

/** Imagem dos testes de integração. Mesma linha do Aurora (17). */
export const POSTGRES_IMAGE = 'postgres:17-alpine';

const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../drizzle', import.meta.url));

export interface TestDatabase {
  db: Db;
  /** Apaga os dados de todas as tabelas, mantendo o esquema. */
  truncate(): Promise<void>;
  stop(): Promise<void>;
}

/**
 * Sobe um PostgreSQL no Testcontainers, aplica as migrations de `drizzle/` com o migrador do
 * `node-postgres` e devolve um `Db` sobre `pg` (P13). Sem Docker, falha com mensagem clara.
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  let container: StartedPostgreSqlContainer;
  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  } catch (error) {
    throw new Error(
      'Os testes de integração precisam do Docker em execução (pnpm test:integration).',
      { cause: error },
    );
  }
  const pool = new pg.Pool({ connectionString: container.getConnectionUri(), max: 5 });
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return {
    db,
    truncate: async () => {
      await db.execute(sql`TRUNCATE TABLE cards, customers`);
    },
    stop: async () => {
      await pool.end();
      await container.stop();
    },
  };
}
