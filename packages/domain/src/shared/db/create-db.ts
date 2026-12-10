import { drizzle, type AwsDataApiPgDatabase } from 'drizzle-orm/aws-data-api/pg';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { createRdsDataClient } from '../aws';
import { loadDbConfig, type DbConfig } from './load-db-config';
import * as schema from './schema';

export type Schema = typeof schema;

/**
 * Banco usado pelos repositórios. Aceita o driver da Data API (produção) e o driver `pg`
 * (testes de integração com Testcontainers), que compartilham o mesmo esquema (padrão P1).
 */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

/** Banco sobre a Data API. É um `Db`, e também o tipo aceito pelo migrador da Data API. */
export type DataApiDb = AwsDataApiPgDatabase<Schema>;

let cached: { key: string; db: DataApiDb } | undefined;

function cacheKey(config: DbConfig): string {
  return [config.clusterArn, config.secretArn, config.database].join('\n');
}

/**
 * Cria o cliente Drizzle sobre a Data API do Aurora.
 * É preguiçoso: a configuração é lida na primeira chamada, não no carregamento do módulo.
 * A instância é reaproveitada entre invocações do mesmo ambiente de execução.
 */
export function createDb(config: DbConfig = loadDbConfig(process.env)): DataApiDb {
  const key = cacheKey(config);
  if (cached?.key === key) {
    return cached.db;
  }
  const db = drizzle(createRdsDataClient(), {
    resourceArn: config.clusterArn,
    secretArn: config.secretArn,
    database: config.database,
    schema,
  });
  cached = { key, db };
  return db;
}

/** Descarta a instância reaproveitada. Só para testes. */
export function resetDbCacheForTesting(): void {
  cached = undefined;
}
