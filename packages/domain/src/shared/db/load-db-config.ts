import { ConfigError } from '../errors';

/** Identificadores da conexão com o Aurora pela Data API. Não são segredos (padrão P1). */
export interface DbConfig {
  clusterArn: string;
  secretArn: string;
  database: string;
}

/** Variáveis de ambiente definidas pelo CDK em cada Lambda. */
export const DB_ENV_VARS = {
  clusterArn: 'DB_CLUSTER_ARN',
  secretArn: 'DB_SECRET_ARN',
  database: 'DB_NAME',
} as const satisfies Record<keyof DbConfig, string>;

type Env = Readonly<Record<string, string | undefined>>;

function isBlank(value: string | undefined): value is undefined {
  return value === undefined || value.trim() === '';
}

/**
 * Lê a configuração do banco das variáveis de ambiente.
 * Lança `ConfigError` com a lista das variáveis ausentes ou vazias, sem imprimir valores.
 */
export function loadDbConfig(env: Env): DbConfig {
  const clusterArn = env[DB_ENV_VARS.clusterArn];
  const secretArn = env[DB_ENV_VARS.secretArn];
  const database = env[DB_ENV_VARS.database];

  const missing: string[] = [];
  if (isBlank(clusterArn)) missing.push(DB_ENV_VARS.clusterArn);
  if (isBlank(secretArn)) missing.push(DB_ENV_VARS.secretArn);
  if (isBlank(database)) missing.push(DB_ENV_VARS.database);

  if (isBlank(clusterArn) || isBlank(secretArn) || isBlank(database)) {
    throw new ConfigError(`Missing database environment variables: ${missing.join(', ')}`, missing);
  }
  return { clusterArn, secretArn, database };
}
