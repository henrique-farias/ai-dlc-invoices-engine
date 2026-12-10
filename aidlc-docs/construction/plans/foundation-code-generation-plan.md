# Plano de Code Generation: U1 `foundation`

Este plano é a única fonte de verdade da geração. A geração só começa depois da sua aprovação.

## 1. Contexto da unidade

| Item | Conteúdo |
|---|---|
| Unidade | U1 `foundation` (onda 1). Sem histórias. Atende os requisitos NFR-FND-01 a NFR-FND-25 |
| Depende de | Nenhuma unidade |
| Quem depende dela | Todas |
| Tabelas | Nenhuma (as migrations de cada unidade entram nas U2 e U3) |
| Projeto | Greenfield, monólito modular em monorepo pnpm |
| Código | Raiz do workspace, nunca em `aidlc-docs/` |
| Documentação | `aidlc-docs/construction/foundation/code/` (só Markdown) |
| Artefatos de entrada | `nfr-requirements/`, `nfr-design/` (P1 a P8, LC-01 a LC-15), `infrastructure-design/`, `shared-infrastructure.md` |

### Raiz do workspace

O `aidlc-state.md` registrava como raiz `\\wsl.localhost\Ubuntu-20.04\home\henrfarias\courses\12-2026-aws-ai-dlc`, o ambiente original do projeto. Revisão de 2026-12-10: o repositório está em `\\wsl.localhost\Ubuntu\home\thomas\projects\ai-dlc-invoices-engine` (no WSL, `~/projects/ai-dlc-invoices-engine`), a pasta que contém `tech-env.md`, `aidlc-docs/` e `.kiro/`. O código é gerado ali, e o Step 1 corrige o `aidlc-state.md`.

## 2. Premissas para aprovação

Estas escolhas completam os artefatos anteriores. As premissas 1, 2, 3, 7 e o Passo 15 foram revisados em 2026-12-10 e aprovados pelo usuário ("Pode seguir e instalar o necessário").

| # | Premissa | Motivo |
|---|---|---|
| 1 | O código é gerado na raiz do repositório no WSL (`~/projects/ai-dlc-invoices-engine`) | Ver a seção 1 |
| 2 | O WSL tem git, Docker, AWS CLI e nvm. O Node 22 do nvm e o pnpm (corepack) são usados para rodar `pnpm install`, `typecheck`, `lint`, `format:check`, os testes e o `cdk synth` quando ele não exigir credenciais. O padrão do nvm continua no Node 24 | Revisão de 2026-12-10 |
| 3 | O `pnpm-lock.yaml` é gerado pelo `pnpm install` e deve ser versionado | Consequência da premissa 2 |
| 4 | As versões das dependências são consultadas no registro do npm (`registry.npmjs.org`) durante a geração, conferidas contra a tabela de compatibilidade do `tech-stack-decisions.md` e gravadas como intervalos (`^`) nos `package.json`. A lista fica em `aidlc-docs/construction/foundation/code/versions.md` | Evita versões de memória |
| 5 | Escopo dos pacotes: `@engine/domain`, `@engine/simulation`, `@engine/api`, `@engine/consumer`, `@engine/closing-job`, `@engine/simulator`, `@engine/cli`, `@engine/web`, `@engine/infra` | Escolha desta etapa |
| 6 | O `cdk.context.json` não é gerado (exige credenciais AWS para a busca da VPC padrão). O `README.md` explica como gerá-lo e versioná-lo | Infrastructure Design, seção 3.3 |
| 7 | O repositório git existente é usado, sem commits automáticos. Um `.gitignore` é criado | Revisão de 2026-12-10 |
| 8 | Duas dependências de desenvolvimento novas: `tsx` (executa `cdk.json` e `db:migrate` em TypeScript) e `@aws-sdk/client-cloudformation` (o `db:migrate` lê as saídas do `DataStack`). O cliente do CloudFormation é criado por uma fábrica em `shared/aws`, como manda a regra do ESLint (P2). `tech-stack-decisions.md` é atualizado | Faltavam no desenho |
| 9 | Os testes ficam ao lado do código (`*.test.ts` e `*.property.test.ts`), inclusive em `infra/lib`. O teste de carga do bundle fica em `infra/lib/bundle-load.test.ts` (o LC-03 apontava para `infra/test/`) | NFR-FND-14 |
| 10 | O `DataStack` recebe a VPC por propriedade. O `bin/app.ts` a obtém por `Vpc.fromLookup`, e os testes passam uma VPC criada na hora | Permite testar sem busca na AWS |
| 11 | Os apps (`apps/*`) e o `packages/simulation` ficam só com o esqueleto (`package.json`, `tsconfig.json`, `src/index.ts` vazio). O `apps/web` não recebe React nem Vite agora (U7) | Unit of work |
| 12 | Cobertura: limites de 80% de linhas ligados em `packages/domain` e `infra`, onde há código na U1. Os demais pacotes rodam `vitest run --passWithNoTests` sem limite até terem código | Q7 = B |
| 13 | O teste de carga do bundle usa um arquivo de teste (`infra/lib/fixtures/hello-handler.ts`) que importa `aws-xray-sdk-core`, que é CommonJS, para exercer o risco R1. As unidades seguintes registram as suas entradas | P4 |

## 3. Requisitos e componentes cobertos

| Componente | Requisitos | Passos |
|---|---|---|
| LC-15 raiz e esqueleto | NFR-FND-05, 06, 09, 25 | 2, 3, 12 |
| LC-11 Vitest | NFR-FND-10 a 14 | 2, 8 |
| LC-12 `turbo.json` | NFR-FND-04, 17 | 2 |
| LC-13 ESLint e Prettier | NFR-FND-08, 21 | 2 |
| LC-14 `pr.yml` | NFR-FND-15 a 18 | 11 |
| LC-06 `loadDbConfig`, `createDb` | NFR-FND-23, P1 | 4, 8 |
| LC-07 fábricas de cliente | NFR-FND-21, 22, P2 | 5, 8 |
| LC-08 `emitMetric` | P7 | 6, 8 |
| LC-10 migrations | P5, RNF-CON-04 | 7 |
| LC-04 `StageConfig` | NFR-FND-01, 03 | 9, 10 |
| LC-01, LC-02, LC-03 | NFR-FND-07, 20, P3, P4 | 9, 10 |
| LC-05 `DataStack` | Infrastructure Design | 9, 10 |

## 4. Testes de propriedade (PBT)

Cobertura planejada para a U1, que só tem código de infraestrutura e utilitários. Não há Functional Design, então a PBT-01 não se aplica. Os candidatos abaixo vêm do NFR Design.

| Regra | Aplicação na U1 |
|---|---|
| PBT-02 (ida e volta) | `emitMetric`: `JSON.parse` da linha devolve nome, valor, unidade e dimensão geradas |
| PBT-03 (invariantes) | `loadDbConfig`: entrada com as três variáveis dá a configuração igual, e sem alguma o erro cita exatamente as que faltam, sem imprimir valores. `resolveStage`: só `dev` e `prod` passam. Nomes de recursos sempre contêm o `stage` |
| PBT-04 (idempotência) | N/A: nenhuma operação da U1 exige idempotência |
| PBT-05 (oráculo) | N/A: sem implementação de referência |
| PBT-06 (estado) | N/A: sem componente com estado mutável |
| PBT-07 (geradores) | Geradores de domínio reutilizáveis em `packages/domain/src/shared/testing/generators.ts` (ARNs, nomes de variável, métricas, `stage`). Excluídos da cobertura |
| PBT-08 (semente) | `vitest.setup.ts` e um teste que prova que `FC_SEED` gera a mesma sequência (NFR-FND-13) |
| PBT-09 | Atendida (NFR Requirements). `fast-check` e `@fast-check/vitest` entram nos `package.json` |
| PBT-10 | Todo teste de propriedade tem um teste de exemplo em arquivo separado para os casos que pesam. Os exemplos fixam o formato do EMF e as mensagens de erro |

## 5. Passos

Cada passo vira `[x]` assim que concluído, na mesma interação.

### Parte 1: Planejamento
- [x] **Passo 0.** Analisar o contexto da unidade, criar este plano, registrar o pedido de aprovação em `audit.md`
- [x] **Passo 0b.** Aprovação do plano pelo usuário (2026-12-10, com as premissas revisadas)

### Parte 2: Geração

#### Estrutura do projeto
- [x] **Passo 1.** Corrigir o `Workspace Root` em `aidlc-docs/aidlc-state.md` para `\\wsl.localhost\Ubuntu\home\thomas\projects\ai-dlc-invoices-engine`
- [x] **Passo 2.** Consultar as versões no registro do npm, gravar `aidlc-docs/construction/foundation/code/versions.md` e criar os arquivos da raiz: `package.json` (privado, `type: module`, `packageManager`, `engines`, scripts `typecheck`, `lint`, `format:check`, `test`, `test:coverage`, `synth`, `audit`, `db:migrate`), `pnpm-workspace.yaml`, `.npmrc`, `.nvmrc` (22), `.gitignore`, `.prettierrc`, `.prettierignore`, `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `moduleResolution: Bundler`, ESM), `eslint.config.js` (`strict-type-checked`, `eslint-plugin-security` e a regra que limita `@aws-sdk/client-*` a `shared/aws`), `turbo.json` (P8), `vitest.shared.ts` e `vitest.setup.ts` (100 execuções, `FC_SEED`, `AWS_XRAY_CONTEXT_MISSING`)
- [x] **Passo 3.** Criar o esqueleto dos pacotes e apps: `packages/domain`, `packages/simulation`, `apps/api`, `apps/consumer`, `apps/closing-job`, `apps/simulator`, `apps/cli`, `apps/web`, `infra`. Cada um com `package.json` (`exports` para `src/index.ts`, scripts `typecheck`, `lint`, `format:check`, `test`), `tsconfig.json` e `src/index.ts` vazio. Cada app com `vitest.config.ts` que importa `vitest.shared.ts`

#### Código compartilhado (`packages/domain/src/shared`)
- [x] **Passo 4.** `shared/errors` (`ConfigError`) e `shared/db`: `loadDbConfig`, `createDb` (preguiçoso, reaproveitado), tipo `Db` (aceita o driver `pg` nos testes), `schema/index.ts` vazio
- [x] **Passo 5.** `shared/aws`: `isLambdaRuntime`, `createRdsDataClient` (repetição `standard`, 3 tentativas, `captureAWSv3Client` dentro do Lambda) e `createCloudFormationClient` (sem instrumentação, para o `db:migrate`)
- [x] **Passo 6.** `shared/observability`: `emitMetric` (EMF, namespace `CardInvoiceEngine`, dimensão `Stage`, writer injetável)
- [x] **Passo 7.** Migrations: `packages/domain/drizzle.config.ts`, `packages/domain/drizzle/` (`.gitkeep` e um `README.md` curto), `packages/domain/scripts/migrate.ts` (comando `pnpm db:migrate --stage <stage>`, lê as saídas do `DataStack`, aplica pelo migrador da Data API, sem imprimir segredos)
- [x] **Passo 8.** Testes do código compartilhado e utilitários de teste:
  - `shared/testing/generators.ts` (PBT-07)
  - `load-db-config.test.ts` e `load-db-config.property.test.ts`
  - `emit-metric.test.ts` e `emit-metric.property.test.ts`
  - `aws-clients.test.ts` (fora do Lambda devolve cliente puro, dentro do Lambda chama `captureAWSv3Client`, com `aws-xray-sdk-core` simulado)
  - `vitest-setup.property.test.ts` (semente reproduzível, NFR-FND-13)
  - `packages/domain/vitest.config.ts` com cobertura v8 e 80% de linhas
- [x] **Passo 8b.** Resumo da camada compartilhada em `aidlc-docs/construction/foundation/code/shared-summary.md`

#### Infraestrutura (`infra/`)
- [x] **Passo 9.** Código do CDK: `infra/package.json`, `cdk.json` (app `tsx bin/app.ts`, contexto `stage: dev`), `bin/app.ts`, `lib/stage.ts` (`Stage`, `resolveStage`, `resourceName`), `lib/bundling.ts` (`lambdaBundling`), `lib/lambda-entries.ts` (registro), `lib/constructs/engine-function.ts` (`EngineFunction`), `lib/stacks/data-stack.ts` (`DataStack`: Aurora PostgreSQL 17 Serverless v2 com Data API, segredo, tópico SNS, saídas, `grantDataApiAccess`, configuração por `stage`) e `lib/fixtures/hello-handler.ts`
- [x] **Passo 10.** Testes do CDK, ao lado do código: `stage.test.ts` e `stage.property.test.ts`, `engine-function.test.ts` (runtime, `arm64`, `TracingConfig: Active`, retenção de 7 dias), `data-stack.test.ts` (versão do engine, Data API, ACU, retenção, proteção contra exclusão por `stage`, sem chave KMS própria, tópico sem `KmsMasterKeyId`, acesso público desligado, saídas), `bundle-load.test.ts` (P4) e `infra/vitest.config.ts` com cobertura e 80% de linhas

#### CI, documentação e verificação
- [x] **Passo 11.** `.github/workflows/pr.yml` (P8, NFR-FND-15 a 18): `pnpm audit --audit-level high`, `typecheck`, `lint`, `format:check`, `test` com cobertura e `synth` para `dev` e `prod`, com `CDK_DEFAULT_ACCOUNT` da variável do repositório, cache do pnpm e do Turborepo, sem deploy
- [x] **Passo 12.** `README.md` na raiz, em português: requisitos (Node 22, pnpm), `pnpm install` e versionar o lockfile, como gerar o `cdk.context.json`, `cdk bootstrap`, ordem de implantação, `pnpm db:migrate`, comandos de qualidade, como reproduzir um teste de propriedade com `FC_SEED`, como usar `--force` no `test`
- [x] **Passo 13.** Documentação da unidade em `aidlc-docs/construction/foundation/code/code-summary.md`: lista de arquivos criados, rastreabilidade para NFR-FND e LC, o que não pôde ser verificado, comandos de verificação
- [x] **Passo 14.** Atualizar `tech-stack-decisions.md` (premissa 8), o `LC-03` em `logical-components.md` (premissa 9) e o `aidlc-state.md`
- [x] **Passo 15.** Verificação real: `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:coverage`, `pnpm synth` (se o contexto da VPC permitir sem credenciais), segunda execução com acerto de cache do Turborepo, e conferir que cada pacote tem `package.json`, `tsconfig.json` e `src/index.ts`, que nenhum código foi parar em `aidlc-docs/` e que nenhuma cópia duplicada foi criada

## 6. Fora do escopo desta unidade

| Item | Onde |
|---|---|
| Logger com `pino` e `LogContext` | U2 |
| Tabelas e migrations de `customers`, `cards` | U2 |
| Tabelas de `invoices`, `ledger_entries`, `processed_events`, `pending_events` | U3 |
| Lambdas, filas, API Gateway | U4 a U8 |
| Workflow de deploy | Depois da U7 |
| `cdk.context.json` | Gerado por quem tem credenciais |
| `pnpm-lock.yaml` | Gerado no primeiro `pnpm install` |

## 7. Estimativa

15 passos, com cerca de 60 arquivos (código, configuração, testes e documentação). A verificação real depende da instalação do Node.js e do pnpm fora desta sessão.

## 8. Conformidade com extensões

| Extensão | Situação |
|---|---|
| Security Baseline | Desabilitada, não verificada |
| Resiliency Baseline | Desabilitada, não verificada |
| PBT-02, 03, 07, 08, 09, 10 | Planejadas (seção 4) |
| PBT-04, 05, 06 | N/A com justificativa (seção 4) |
