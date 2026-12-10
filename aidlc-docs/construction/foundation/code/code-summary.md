# Resumo do Code Generation: U1 `foundation`

Plano: `aidlc-docs/construction/plans/foundation-code-generation-plan.md`. Código na raiz do repositório (`~/projects/ai-dlc-invoices-engine` no WSL). 93 arquivos criados, incluindo o `pnpm-lock.yaml`. Nenhum arquivo existente de código foi alterado (projeto greenfield).

Detalhes da camada compartilhada: `shared-summary.md`. Versões: `versions.md`.

## 1. Arquivos criados

### Raiz

| Arquivo | Componente |
|---|---|
| `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.npmrc`, `.nvmrc`, `.gitignore` | LC-15 |
| `tsconfig.base.json`, `tsconfig.json` (arquivos `.ts` da raiz) | LC-15 |
| `eslint.config.js`, `.prettierrc`, `.prettierignore` | LC-13 |
| `turbo.json` | LC-12 |
| `vitest.shared.ts`, `vitest.setup.ts`, `vitest.fast-check.ts` | LC-11 |
| `.github/workflows/pr.yml` | LC-14 |
| `README.md` | NFR-FND-25 |

### Pacotes sem código (esqueleto)

`packages/simulation`, `apps/api`, `apps/consumer`, `apps/closing-job`, `apps/simulator`, `apps/cli` e `apps/web`, cada um com `package.json`, `tsconfig.json`, `vitest.config.ts` e `src/index.ts` vazio. Dependências internas já declaradas: os apps de backend dependem de `@engine/domain`, e `simulator` e `cli` também de `@engine/simulation`. O `apps/web` não depende de nenhum pacote.

### `packages/domain`

| Arquivo | Componente |
|---|---|
| `src/index.ts`, `src/shared/index.ts` e os `index.ts` de cada pasta | API pública |
| `src/shared/errors/config-error.ts` | `ConfigError` |
| `src/shared/db/load-db-config.ts`, `create-db.ts`, `schema/index.ts` | LC-06 |
| `src/shared/aws/runtime.ts`, `rds-data-client.ts`, `cloudformation-client.ts` | LC-07 |
| `src/shared/observability/emit-metric.ts` | LC-08 |
| `src/shared/testing/generators.ts` | PBT-07 |
| `drizzle.config.ts`, `drizzle/.gitkeep`, `drizzle/README.md`, `scripts/migrate.ts`, `scripts/migrate-lib.ts` | LC-10 |
| 7 arquivos de teste (ver `shared-summary.md`) | NFR-FND-12 a 14, PBT-02, 03, 08, 10 |

### `infra`

| Arquivo | Componente |
|---|---|
| `package.json`, `tsconfig.json`, `cdk.json`, `vitest.config.ts` | LC-15 |
| `bin/app.ts` | App do CDK (`stage`, conta, etiquetas, `DataStack` com `Vpc.fromLookup`) |
| `lib/stage.ts` | LC-04 |
| `lib/bundling.ts` | LC-02 |
| `lib/lambda-entries.ts` | LC-03 (registro, vazio até a U4) |
| `lib/constructs/engine-function.ts` | LC-01 |
| `lib/stacks/data-stack.ts` | LC-05 |
| `lib/fixtures/hello-handler.ts` | Fixture do teste de carga (premissa 13) |
| `lib/stage.test.ts`, `lib/stage.property.test.ts`, `lib/constructs/engine-function.test.ts`, `lib/stacks/data-stack.test.ts`, `lib/bundle-load.test.ts` | Testes |

## 2. Rastreabilidade

| Requisito | Onde | Verificado por |
|---|---|---|
| NFR-FND-01 (`stage`) | `infra/lib/stage.ts`, `bin/app.ts` | `stage.test.ts`, `stage.property.test.ts`, síntese local do `prod` |
| NFR-FND-03 (nomes por `stage`) | `resourceName`, `stackName` | Propriedade "o mesmo sufixo nunca colide entre stages" |
| NFR-FND-04 (Turborepo) | `turbo.json` | Segunda execução com 18 de 18 tarefas em cache. Alterar `packages/domain` invalida `typecheck` e `test` de todos os pacotes que dependem dele, e o `apps/web` continua em cache |
| NFR-FND-05, 06, 09 | `tsconfig.base.json`, `package.json` de cada pacote | `pnpm typecheck` |
| NFR-FND-07 (esbuild ESM) | `lambdaBundling`, `EngineFunction` | `engine-function.test.ts` (síntese com empacotamento real), `bundle-load.test.ts` |
| NFR-FND-08 | `eslint.config.js`, `.prettierrc` | `pnpm lint`, `pnpm format:check` |
| NFR-FND-10 (80% de linhas) | `vitest.shared.ts`, `vitest.config.ts` de `domain` e `infra` | `domain` 100%, `infra` 98% |
| NFR-FND-12, 13 | `vitest.setup.ts`, `vitest.fast-check.ts` | `vitest-setup.property.test.ts`, `FC_SEED=1234567` e `FC_SEED=abc` executados |
| NFR-FND-14 | `include` e `exclude` do `vitest.shared.ts` | Pares `*.test.ts` e `*.property.test.ts` |
| NFR-FND-15 a 18 | `.github/workflows/pr.yml` | Não executado no GitHub (ver seção 4) |
| NFR-FND-16 | Script `deps:audit` | `pnpm run audit` passa, com 1 achado `moderate` |
| NFR-FND-20 | `EngineFunction` | `TracingConfig: Active` no teste |
| NFR-FND-21 | `shared/aws`, regra `no-restricted-imports` | `aws-clients.test.ts`. A regra pegou de fato uma importação no `scripts/migrate.ts`, corrigida movendo `describeStackOutputs` para `shared/aws` |
| NFR-FND-22 | `vitest.setup.ts`, `scripts/migrate.ts` | Testes e `db:migrate` rodam sem erro de contexto do X-Ray |
| NFR-FND-23 | `loadDbConfig`, `DataStack` | Mensagens só com nomes. O segredo é gerado pelo Secrets Manager, e o código não lê a senha |
| NFR-FND-25 | `README.md` | Comandos do README executados |
| P5 (migrations) | `scripts/migrate.ts` | `--stage qa` falha com a mensagem de uso. `--stage dev` sem migrations sai com código 0 |

## 3. Ajustes em relação ao desenho

| # | Ajuste | Motivo |
|---|---|---|
| 1 | `DataStackProps.vpc` é uma função `(scope) => IVpc`, e não um `IVpc` pronto (premissa 10) | `Vpc.fromLookup` precisa ser chamado dentro de um stack com conta e região. Com a função, o `bin/app.ts` faz a busca dentro do próprio `DataStack`, sem stack extra, e os testes criam uma VPC na hora |
| 2 | `createDb` devolve `DataApiDb` (`AwsDataApiPgDatabase<Schema>`), que é um `Db` | O migrador da Data API exige o tipo específico |
| 3 | `EngineFunction` é um construct que contém o `NodejsFunction` (propriedade `function`) e o `LogGroup`, e recebe `stage` e `name` além do previsto em `logical-components.md` | O grupo de logs precisa existir antes da função, e o nome da função deriva do `stage` |
| 4 | Padrões do `EngineFunction`: 512 MB e 10 segundos | O desenho não fixou valores. Cada unidade pode mudar pela propriedade |
| 5 | `DataStack.dbEnvironment()` devolve as três variáveis do P1 | Evita que cada unidade monte os nomes à mão |
| 6 | `grantDataApiAccess` monta as permissões à mão, em vez de usar o método do `DatabaseCluster` | O método do CDK concede também `secretsmanager:DescribeSecret`. O desenho (seção 3.6) pede só `GetSecretValue` |
| 7 | Aurora `VER_17_9` | Maior versão da linha 17 na `aws-cdk-lib` 2.278.0. A Data API em `us-east-1` aceita 17.4 ou superior |
| 8 | `describeStackOutputs` em `shared/aws/cloudformation-client.ts` | A regra do ESLint proíbe importar valores do SDK (incluindo comandos) fora de `shared/aws` |
| 9 | Os scripts `format:check` dos pacotes passam `--ignore-path` para o `.prettierignore` da raiz | O Prettier só lê o `.prettierignore` da pasta em que roda, e conferia `coverage/` e `cdk.out/` |
| 10 | Os intervalos do AWS SDK e do `@types/node` foram baixados (`versions.md`) | Política de idade mínima de versão do pnpm 12 |

## 4. O que não pôde ser verificado

| Item | Situação | Como verificar |
|---|---|---|
| `cdk synth` pelo CLI | Falha como previsto: "Need to perform AWS calls for account ..., but no credentials have been configured". Falta o `infra/cdk.context.json` | Com credenciais da conta: `CDK_DEFAULT_ACCOUNT=<conta> pnpm --filter @engine/infra run synth` e commit do `cdk.context.json` (README) |
| Síntese completa do app | Feita sem o CLI e sem chamadas à AWS, com a VPC fictícia do CDK e `stage=prod`: o stack `CardInvoiceEngine-Data-prod` sai com cluster `card-invoice-engine-prod-db`, versão 17.9, proteção contra exclusão, `DeletionPolicy: Retain` e as etiquetas `Project`, `Stage` e `Unit` | Repetir com o contexto real |
| Workflow `pr.yml` | Não executado no GitHub. As versões das actions (`checkout@v7`, `setup-node@v7`, `cache@v6`, `pnpm/action-setup@v6`) foram conferidas nas tags dos repositórios | Abrir um pull request com a variável `CDK_DEFAULT_ACCOUNT` definida |
| `cdk deploy`, `db:migrate` contra a AWS, comportamento da Data API (risco R4) | Fora do escopo local | Build and Test, no `dev` |

## 5. Avisos do ESLint

O `pnpm lint` passa com 7 avisos do `eslint-plugin-security`, todos sem risco: 5 de `detect-object-injection` em índices de vetores e de objetos montados no próprio código (`migrate-lib.ts` e um teste), 1 de `detect-non-literal-fs-filename` no `existsSync` do caminho fixo das migrations e 1 de `detect-possible-timing-attacks` na comparação do e-mail de alertas com `''`. Nenhuma regra foi desligada.

## 6. Comandos de verificação

```sh
nvm use && corepack enable
pnpm install --frozen-lockfile
pnpm run audit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm exec turbo run test:coverage --force
```

Resultado em 2026-12-10: todos passam. Testes: 40 em `packages/domain`, 31 em `infra`.

## 7. Conformidade com extensões

| Regra | Situação |
|---|---|
| Security Baseline, Resiliency Baseline | Desabilitadas, não verificadas |
| PBT-02 (ida e volta) | Atendida: `emit-metric.property.test.ts` |
| PBT-03 (invariantes) | Atendida: `load-db-config.property.test.ts`, `stage.property.test.ts` |
| PBT-04, 05, 06 | N/A (seção 4 do plano) |
| PBT-07 (geradores) | Atendida: `shared/testing/generators.ts`, exportado em `@engine/domain/testing` e usado pelo `infra` |
| PBT-08 (semente) | Atendida: `vitest.fast-check.ts`, `vitest.setup.ts` e o teste da semente |
| PBT-09 | Atendida: `fast-check` 4.11.0 e `@fast-check/vitest` 0.6.2 instalados |
| PBT-10 | Atendida: cada arquivo de propriedade tem um arquivo de exemplos ao lado |
