# Camada compartilhada: U1 `foundation`

Código em `packages/domain/src/shared/`, exportado por `@engine/domain`. A U2 completa a pasta (`Logger`, tipos de valor, paginação, `Clock`).

## Componentes

| Componente | Arquivo | O que faz | Padrão |
|---|---|---|---|
| `ConfigError` | `errors/config-error.ts` | Erro de configuração com a lista `missing` dos nomes ausentes. A mensagem nunca traz valores | NFR-FND-23 |
| `loadDbConfig(env)` | `db/load-db-config.ts` | Lê `DB_CLUSTER_ARN`, `DB_SECRET_ARN` e `DB_NAME`. Valor vazio ou só com espaços conta como ausente | P1 |
| `createDb(config?)` | `db/create-db.ts` | Cliente Drizzle sobre a Data API. Lê o ambiente só na chamada e reaproveita a instância enquanto a configuração for a mesma | P1 |
| `Db`, `DataApiDb`, `Schema` | `db/create-db.ts` | `Db` = `PgDatabase<PgQueryResultHKT, Schema>`, aceito pelo driver da Data API e pelo `pg`. `DataApiDb` é o tipo devolvido por `createDb`, exigido pelo migrador da Data API | P1 |
| Esquema | `db/schema/index.ts` | Vazio. U2 e U3 acrescentam as tabelas | P5 |
| `isLambdaRuntime`, `instrumentAwsClient` | `aws/runtime.ts` | Detecta o Lambda por `AWS_LAMBDA_FUNCTION_NAME` e aplica `captureAWSv3Client` só dentro dele | P2 |
| `AWS_CLIENT_RETRY` | `aws/runtime.ts` | `retryMode: 'standard'`, `maxAttempts: 3`, comum a todas as fábricas | P1, P2 |
| `createRdsDataClient()` | `aws/rds-data-client.ts` | Cliente da Data API instrumentado | P2 |
| `createCloudFormationClient(region)`, `describeStackOutputs` | `aws/cloudformation-client.ts` | Usados só pelo `db:migrate`. Fora do índice do pacote, porque o SDK do CloudFormation é dependência de desenvolvimento | P5 |
| `emitMetric(input, write?)` | `observability/emit-metric.ts` | Linha EMF com namespace `CardInvoiceEngine` e dimensão `Stage`. Recusa nome vazio, `_aws`, `Stage` e valor não finito | P7 |
| Geradores de teste | `testing/generators.ts` | ARNs, nomes de banco, variáveis, métricas e `stage`. Exportados em `@engine/domain/testing` | PBT-07 |

## Migrations

| Item | Arquivo |
|---|---|
| Configuração do `drizzle-kit` | `packages/domain/drizzle.config.ts` (`dialect: postgresql`, saída em `drizzle/`) |
| Pasta das migrations | `packages/domain/drizzle/` (`.gitkeep` e `README.md`) |
| Comando | `pnpm db:migrate --stage <dev\|prod>` → `packages/domain/scripts/migrate.ts` |
| Partes testáveis | `packages/domain/scripts/migrate-lib.ts` (`parseMigrateArgs`, `dataStackName`, `dbConfigFromOutputs`) |

Sem `meta/_journal.json` (nenhuma migration gerada ainda), o comando informa que não há nada a aplicar e sai com código 0. Isso foi conferido com `pnpm db:migrate --stage dev`. Um `stage` inválido sai com código 1 e a mensagem de uso.

## Testes

| Arquivo | Tipo | O que prova |
|---|---|---|
| `db/load-db-config.test.ts` | Exemplo | Mensagem e ordem dos nomes, vazio como ausente, nenhum valor na mensagem |
| `db/load-db-config.property.test.ts` | PBT-03 | Com as três variáveis (e extras quaisquer), a configuração é igual à entrada. Com qualquer combinação de ausente ou vazia, o erro lista exatamente as que faltam, e a mensagem é formada só pelos nomes |
| `db/create-db.test.ts` | Exemplo | Reaproveitamento por configuração e leitura preguiçosa do ambiente |
| `aws/aws-clients.test.ts` | Exemplo | Fora do Lambda devolve cliente puro, dentro chama `captureAWSv3Client` (simulado), repetição `standard` com 3 tentativas, CloudFormation sem instrumentação, `describeStackOutputs` |
| `observability/emit-metric.test.ts` | Exemplo | Formato exato do EMF, saída padrão com quebra de linha, nomes reservados e valores não finitos |
| `observability/emit-metric.property.test.ts` | PBT-02 | `JSON.parse` da linha devolve nome, valor, unidade e `Stage` |
| `testing/vitest-setup.property.test.ts` | PBT-08 | A mesma `FC_SEED` gera a mesma sequência duas vezes. Sem `FC_SEED` a semente fica aleatória. Valor inválido falha. 100 execuções por propriedade |
| `scripts/migrate-lib.test.ts` | Exemplo | Leitura de `--stage`, nome do stack, saídas ausentes |

Cobertura do pacote: 100% de linhas (limite de 80%).
