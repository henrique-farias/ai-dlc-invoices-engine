# Componentes lógicos: U1 `foundation`

Base: `nfr-design-patterns.md` (P1 a P8) e `unit-of-work.md` (escopo da U1).

Os caminhos são o destino no repositório. A U1 cria os itens marcados "U1". Os marcados "U2 em diante" são parte do desenho, mas o código nasce na unidade indicada.

## 1. Componentes

### Infraestrutura (`infra/`)

| ID | Componente | Caminho | Responsabilidade | Padrão | Entrega |
|---|---|---|---|---|---|
| LC-01 | `EngineFunction` | `infra/lib/constructs/engine-function.ts` | Construct de Lambda: `nodejs22.x`, `arm64`, ESM, rastreamento ativo, grupo de logs de 7 dias, uma role por função, `NODE_OPTIONS=--enable-source-maps` | P3 | U1 |
| LC-02 | `lambdaBundling` | `infra/lib/bundling.ts` | Opções do esbuild em um só lugar (banner `createRequire`, `externalModules: []`, alvo `node22`, mapas de origem). Usadas pelo construct e pelo teste de carga | P3, P4 | U1 |
| LC-03 | Teste de carga do bundle | `infra/lib/bundle-load.test.ts` e `infra/lib/lambda-entries.ts` (o teste fica ao lado do código, NFR-FND-14; ajuste do Code Generation da U1) | Empacota cada entrada registrada com o esbuild e a carrega com `node` | P4 | U1 (teste e registro). Cada unidade registra a sua entrada |
| LC-04 | `StageConfig` | `infra/lib/stage.ts` | Lê `stage` (`dev` ou `prod`) do contexto do CDK, valida e fornece o prefixo dos nomes de recursos | NFR-FND-01, 03 | U1 |
| LC-05 | `DataStack` | `infra/lib/stacks/data-stack.ts` | Aurora Serverless v2, segredo e tópico SNS `alerts`. Sem KMS próprio. Saídas: ARN do cluster, ARN do segredo, nome do banco e ARN do tópico. Detalhes em `infrastructure-design/infrastructure-design.md` | P1, P5 | U1 |

### Código compartilhado (`packages/domain/src/shared/`)

| ID | Componente | Caminho | Responsabilidade | Padrão | Entrega |
|---|---|---|---|---|---|
| LC-06 | `loadDbConfig`, `createDb` | `shared/db/` | Valida `DB_CLUSTER_ARN`, `DB_SECRET_ARN` e `DB_NAME`. Cria o cliente do Drizzle sobre a Data API, de forma preguiçosa e reaproveitada. Define o tipo `Db` que aceita o driver `pg` nos testes | P1 | U1 |
| LC-07 | Fábricas de cliente AWS | `shared/aws/` | `createRdsDataClient`, `createSqsClient`, `createSecretsManagerClient`, `createSsmClient`. Aplicam repetição `standard` e `captureAWSv3Client` dentro do Lambda | P2 | U1 (`createRdsDataClient`). As demais são criadas pela unidade que as usa, no mesmo padrão |
| LC-08 | `emitMetric` | `shared/observability/` | Escreve uma linha EMF na saída padrão. Writer injetável | P7 | U1 |
| LC-09 | `Logger` e `LogContext` | `shared/logging/` | Interface com contexto tipado e implementação em `pino` com `redact` | P6 | U2 em diante |

### Banco e migrations (`packages/domain/`)

| ID | Componente | Caminho | Responsabilidade | Padrão | Entrega |
|---|---|---|---|---|---|
| LC-10 | Ferramental de migrations | `packages/domain/drizzle.config.ts`, `packages/domain/drizzle/`, `packages/domain/scripts/migrate.ts` | Configuração do `drizzle-kit`, pasta de migrations SQL e o comando `pnpm db:migrate --stage <stage>` | P5 | U1 (estrutura e comando). Cada unidade acrescenta as migrations das suas tabelas |

### Esteira e qualidade (raiz)

| ID | Componente | Caminho | Responsabilidade | Padrão | Entrega |
|---|---|---|---|---|---|
| LC-11 | Configuração do Vitest | `vitest.config.ts`, `vitest.setup.ts` | Cobertura v8 com 80% de linhas, inclusão de `*.test.ts` e `*.property.test.ts`, `fc.configureGlobal` com 100 execuções e `FC_SEED`, `AWS_XRAY_CONTEXT_MISSING=IGNORE_ERROR` | NFR-FND-10 a 14, P2 | U1 |
| LC-12 | `turbo.json` | `turbo.json` | Tarefas e política de cache | P8 | U1 |
| LC-13 | Configuração do ESLint e do Prettier | `eslint.config.js`, `.prettierrc` | `strict-type-checked`, `eslint-plugin-security`, e a regra que proíbe importar valores de `@aws-sdk/client-*` fora de `shared/aws` | P2 | U1 |
| LC-14 | Workflow de pull request | `.github/workflows/pr.yml` | `pnpm audit --audit-level high`, `typecheck`, `lint`, `format:check`, `test` com cobertura e `synth` para `dev` e `prod`. Cache do pnpm e do Turborepo. Sem deploy | P8, NFR-FND-15 a 18 | U1 |
| LC-15 | Raiz do monorepo e esqueleto | `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `README.md`, pacotes e apps vazios | `type: module`, `engines`, `packageManager`, `noUncheckedIndexedAccess`, `moduleResolution: Bundler`, `exports` para `src/index.ts` | NFR-FND-05, 06, 09, 25 | U1 |

## 2. Relações

```mermaid
flowchart TD
    Dev["Pessoa desenvolvedora"]
    CI["LC-14 pr.yml"]
    Turbo["LC-12 turbo.json"]
    Lint["LC-13 ESLint e Prettier"]
    Vitest["LC-11 Vitest"]
    Fn["LC-01 EngineFunction"]
    Bundling["LC-02 lambdaBundling"]
    Smoke["LC-03 teste de carga"]
    Stage["LC-04 StageConfig"]
    Data["LC-05 DataStack"]
    Db["LC-06 createDb"]
    Aws["LC-07 fabricas de cliente"]
    Metric["LC-08 emitMetric"]
    Log["LC-09 Logger"]
    Mig["LC-10 migrations"]

    Dev -->|db migrate| Mig
    CI --> Turbo
    Turbo --> Lint
    Turbo --> Vitest
    Vitest --> Smoke
    Smoke --> Bundling
    Fn --> Bundling
    Fn --> Stage
    Data --> Stage
    Db --> Aws
    Mig --> Db
    Mig -.->|saidas| Data
    Lint -.->|regra de importacao| Aws
    Log -.->|U2| Metric
```

As setas pontilhadas indicam relação de configuração ou de unidade posterior. `Log` e `Metric` são independentes em tempo de execução: o `emitMetric` não usa o `Logger` (P7).

### Alternativa em texto

```
CI (pr.yml) -> Turborepo -> ESLint/Prettier, Vitest
Vitest -> teste de carga do bundle -> lambdaBundling
EngineFunction -> lambdaBundling, StageConfig
DataStack -> StageConfig
createDb -> fábricas de cliente AWS
migrations (db:migrate) -> createDb; lê as saídas do DataStack
ESLint -> regra: valores de @aws-sdk/client-* só em shared/aws
Logger (U2) e emitMetric: independentes em tempo de execução
```

## 3. Interfaces

Assinaturas de referência. O Code Generation as fixa.

```ts
// shared/db
export interface DbConfig { clusterArn: string; secretArn: string; database: string }
export function loadDbConfig(env: Record<string, string | undefined>): DbConfig; // lança ConfigError com os nomes que faltam
export function createDb(config?: DbConfig): Db;                                  // reaproveita a instância por ambiente de execução

// shared/aws
export function createRdsDataClient(): RDSDataClient;
// demais fábricas seguem o mesmo padrão e são criadas pela unidade que as usa

// shared/observability
export interface MetricInput {
  name: string;
  value: number;
  unit: 'Milliseconds' | 'Count' | 'None';
  dimensions: { Stage: string };
}
export function emitMetric(input: MetricInput, write?: (line: string) => void): void;

// infra
export type Stage = 'dev' | 'prod';
export function resolveStage(app: App): Stage;  // lê o contexto `stage`, falha se inválido
export interface EngineFunctionProps { entry: string; handler?: string; environment?: Record<string, string>; memorySize?: number; timeout?: Duration }
```

## 4. Verificações

| Verificação | Resultado |
|---|---|
| Todo padrão P1 a P8 tem componente | Sim (P1: LC-06, 07. P2: LC-07, 13. P3: LC-01, 02. P4: LC-03. P5: LC-10. P6: LC-09. P7: LC-08. P8: LC-12, 14) |
| Todo item do escopo da U1 em `unit-of-work.md` tem componente | Sim (raiz e esqueleto: LC-15. Drizzle e conexão: LC-06, 10. CDK: LC-01 a 05. CI: LC-14) |
| Nenhum componente da U1 depende de código de outra unidade | Sim. LC-09 é da U2 e nenhum componente da U1 o usa |
| Componentes de outras unidades marcados | Sim (LC-07 parcial e LC-09) |
