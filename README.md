# Motor de faturas de cartão de crédito

Monólito modular em TypeScript, orientado a eventos, que recebe os webhooks do emissor (Stark Infra), mantém lançamentos e faturas no Aurora PostgreSQL e expõe uma API e uma tela de consulta. A documentação do projeto está em `aidlc-docs/`.

## Requisitos

- Node.js 22 (`.nvmrc`). Com nvm: `nvm use`
- pnpm 12, pela versão do campo `packageManager`. Com corepack: `corepack enable`
- Para implantar: AWS CLI com credenciais da conta e o CDK bootstrap feito em `us-east-1`

## Instalação

```sh
pnpm install
```

O `pnpm-lock.yaml` é versionado. No CI, a instalação usa `--frozen-lockfile`. Depois de mudar um `package.json`, rode `pnpm install` e faça commit do lockfile.

O pnpm 12 só roda scripts de instalação das dependências liberadas em `allowBuilds` (`pnpm-workspace.yaml`). Hoje só o `esbuild` está liberado. Também recusa versões publicadas há pouco tempo, e nesse caso escolhe a versão mais nova que já cumpre a política.

## Estrutura

| Pasta                                                                                     | Conteúdo                                                                                                              |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `packages/domain`                                                                         | Domínio (`shared`, e nas próximas unidades `customers`, `cycles`, `invoices`, `ledger`), conexão Drizzle e migrations |
| `packages/simulation`                                                                     | Construtores de payload para seed e simulação (U8)                                                                    |
| `apps/api`, `apps/consumer`, `apps/closing-job`, `apps/simulator`, `apps/cli`, `apps/web` | Lambdas, CLI e tela. Por enquanto só o esqueleto                                                                      |
| `infra`                                                                                   | App do AWS CDK (`DataStack` e o construct `EngineFunction`)                                                           |

Os pacotes exportam o código-fonte (`src/index.ts`). Não há etapa de build das bibliotecas.

## Comandos de qualidade

O Turborepo executa cada tarefa em todos os pacotes, na ordem de dependência, e guarda o resultado em cache.

| Comando                 | O que faz                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`        | `tsc --noEmit` em modo `strict`                                                                                                       |
| `pnpm lint`             | ESLint (`strict-type-checked` e `eslint-plugin-security`)                                                                             |
| `pnpm format:check`     | Prettier em modo verificação. `pnpm format` corrige                                                                                   |
| `pnpm test`             | Vitest                                                                                                                                |
| `pnpm test:coverage`    | Vitest com cobertura (mínimo de 80% de linhas em `packages/domain` e `infra`, 100% de linhas e ramos em `packages/domain/src/cycles`) |
| `pnpm test:integration` | Testes de integração com PostgreSQL 17 no Testcontainers. Exige Docker em execução. Fora do `pnpm test` e do CI                       |
| `pnpm run audit`        | `pnpm audit --audit-level high` (falha em `high` e `critical`)                                                                        |
| `pnpm synth`            | `cdk synth` para `dev` e `prod`                                                                                                       |

Use `pnpm run audit`, e não `pnpm audit`, para passar pelo script do repositório.

### Cache e `--force`

Uma tarefa sem mudança nas entradas vem do cache e não roda de novo. Para os testes de propriedade, isso significa que não há semente nova. Para rodar tudo de novo:

```sh
pnpm exec turbo run test --force
```

O CI usa `--force` no `test:coverage`.

### Testes

- Exemplos em `*.test.ts` e propriedades em `*.property.test.ts`, na pasta do código.
- Testes de integração em `*.integration.test.ts` ficam fora do `pnpm test`. Rodam com `pnpm test:integration`, que sobe um PostgreSQL 17 no Docker e aplica as migrations de `packages/domain/drizzle/`. A primeira execução baixa a imagem `postgres:17-alpine`.
- Dublês e geradores de teste ficam em `@engine/domain/testing`. O ESLint proíbe importá-los fora de arquivos de teste.
- Toda propriedade roda 100 vezes com semente aleatória. Na falha, o fast-check imprime a semente e o caminho do contraexemplo.

Para reproduzir a falha de uma propriedade, passe a semente impressa:

```sh
FC_SEED=1234567 pnpm --filter @engine/domain exec vitest run src/shared/db/load-db-config.property.test.ts
```

## Infraestrutura

Região `us-east-1`, conta única. O `stage` (`dev` ou `prod`) vem do contexto do CDK, com `dev` como padrão em `infra/cdk.json`. Só o `dev` é implantado.

### Antes da primeira síntese: `cdk.context.json`

O `DataStack` usa a VPC padrão da conta (`Vpc.fromLookup`). O resultado da busca fica em `infra/cdk.context.json`, que deve ser versionado para que o CI sintetize sem credenciais. O arquivo contém o ID da conta, da VPC e das sub-redes. Não são segredos, mas identificam a conta: avalie isso se o repositório for público.

Com credenciais da conta:

```sh
export CDK_DEFAULT_ACCOUNT=<id-da-conta>
pnpm --filter @engine/infra run synth
git add infra/cdk.context.json
```

No GitHub, defina a variável de repositório `CDK_DEFAULT_ACCOUNT`. Sem ela, ou sem o `cdk.context.json`, o passo de síntese do CI falha com uma mensagem explicando o que falta.

### Ordem de implantação

1. Uma vez por conta e região: `pnpm --filter @engine/infra exec cdk bootstrap aws://<id-da-conta>/us-east-1`
2. Se faltar a busca da VPC: síntese com credenciais e commit do `cdk.context.json` (seção acima)
3. `pnpm --filter @engine/infra exec cdk deploy CardInvoiceEngine-Data-dev -c stage=dev`
4. `pnpm db:migrate --stage dev`
5. Stacks das próximas unidades, nesta ordem: Data, Ingestion, QueryApi, Closing, Web, Simulator. Depois de cada unidade que cria tabelas, rode de novo o `pnpm db:migrate --stage dev`

Para receber os alertas por e-mail, acrescente `-c alertEmail=<email>` ao `cdk deploy`.

Para remover o ambiente, apague os stacks na ordem inversa. No `dev`, `cdk destroy CardInvoiceEngine-Data-dev` apaga o banco sem snapshot final. Tire um snapshot manual antes, se os dados importarem.

### Migrations

```sh
pnpm --filter @engine/domain db:generate   # gera o SQL a partir do esquema Drizzle
pnpm db:migrate --stage dev                # aplica pela Data API
```

O `db:migrate` lê as saídas do stack `CardInvoiceEngine-Data-<stage>` e aplica as migrations de `packages/domain/drizzle/`. Quem executa precisa de `cloudformation:DescribeStacks` no stack, das ações `rds-data:ExecuteStatement`, `BatchExecuteStatement`, `BeginTransaction`, `CommitTransaction` e `RollbackTransaction` no cluster, e de `secretsmanager:GetSecretValue` no segredo. As migrations só avançam. Um erro se corrige com uma nova migration.
