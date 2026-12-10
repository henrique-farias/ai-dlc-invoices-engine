# Plano de Code Generation: U2 `domain-base`

Este plano é a única fonte de verdade da geração. A geração só começa depois da sua aprovação.

## 1. Contexto da unidade

| Item | Conteúdo |
|---|---|
| Unidade | U2 `domain-base` (onda 2): `shared` (restante), `customers` e `cycles` em `packages/domain/src/` |
| Histórias | US-4.2 (primária, critérios #1 a #5). Fornece código para US-4.1, US-4.3, US-4.6 e US-5.x (U3, U5), US-6.2 e US-6.6 (U6) e RF-70 (seed, U8) |
| Depende de | U1 `foundation` (monorepo, `shared/db`, `shared/aws`, `shared/observability`, `ConfigError`, Vitest, ESLint, `infra`) |
| Quem depende dela | U3 a U8 |
| Tabelas | `customers` e `cards` (primeira migration do repositório) |
| Código | Raiz do repositório (`~/projects/ai-dlc-invoices-engine` no WSL), nunca em `aidlc-docs/` |
| Documentação | `aidlc-docs/construction/domain-base/code/` (só Markdown) |
| Artefatos de entrada | `functional-design/` (SH, CU, CY, P-01 a P-18), `nfr-requirements/` (NFR-DMB-01 a 20), `nfr-design/` (P9 a P16, LC-09, LC-16 a LC-30), `infrastructure-design/` |

## 2. Premissas para aprovação

| # | Premissa | Motivo |
|---|---|---|
| 1 | Mesmo ambiente da U1: Node 22.24 pelo nvm, pnpm pelo corepack, Docker 29.6 no WSL. Todos os gates rodam de verdade, incluindo `pnpm test:integration` com Docker | U1, P13 |
| 2 | Versões consultadas no registro do npm durante a geração e gravadas como intervalos `^`. A política de idade mínima do pnpm 12 pode baixar a versão instalada. Lista em `domain-base/code/versions.md` | Política da U1 |
| 3 | Sem commits automáticos. Os arquivos `*Zone.Identifier` não são tocados | U1, premissa 7 |
| 4 | `CustomerQueryService` passa a depender de uma porta de leitura, `CustomerReadRepository` (`listAfterId(afterId, limit)`, `findById(id)`), e não do `Db` direto. A lógica de cursor e de página fica no serviço e é testada em memória (P-17). A implementação do Drizzle é coberta pelo teste de integração | Ajuste de contrato (`domain-entities.md` previa `{ db }`). Sem isso, P-17 só rodaria com banco |
| 5 | Datas de calendário (`IsoDate`) são convertidas para `Date` ao meio-dia do fuso do processo para usar `addDays`, `subDays` e `addMonths` do `date-fns`, e de volta com `format`. Meio-dia evita qualquer efeito de horário de verão do fuso da máquina. A suíte é rodada uma vez com `TZ=UTC` e uma vez com `TZ=America/Sao_Paulo` no Passo 18 | O `date-fns` 4 usa o fuso local do processo. A Lambda roda em UTC e a máquina de desenvolvimento pode não rodar |
| 6 | `toCaptureDate` interpreta o texto com expressão regular própria (CY-05), monta o instante com `Date.UTC` menos o deslocamento informado, rejeita data ou hora inexistentes comparando os campos de volta, e usa `formatInTimeZone` do `date-fns-tz` para a data em São Paulo | O `Date.parse` do JavaScript aceita formatos fora de CY-05 |
| 7 | Formato de UUID aceito em `getCustomer` e no cursor: 36 caracteres hexadecimais com hifens, minúsculas ou maiúsculas (CU-15) | Detalhe de implementação |
| 8 | A trava de `findByNameKey` usa `.for('update')` do Drizzle. A unidade de trabalho usa `db.transaction`, disponível no driver da Data API e no `pg` | P12 |
| 9 | `CustomerInvoicesPort` não tem implementação real até a U3. O `createInMemoryCustomerStore` aceita uma função `hasInvoices` configurável, e o teste de integração usa uma implementação de teste que responde `false` ou `true` | Follow-up 3 = B |
| 10 | O `bundle-load.test.ts` da U1 ganha um fixture que importa o `Logger`, para conferir que o `pino` empacotado pelo esbuild carrega sem `transport` | `tech-stack-decisions.md` da U2, seção 2 |
| 11 | `@engine/domain/testing` passa a apontar para `src/shared/testing/index.ts`, que reexporta os geradores da U1 sem mudar os nomes. O `infra` continua importando os mesmos nomes | P14 |
| 12 | As regras de fronteira (P15) entram no `eslint.config.js` da raiz. O teste que prova que elas disparam roda o ESLint pela API Node sobre textos de exemplo, sem arquivos de fixture no repositório | Evita arquivos com importação proibida que o próprio `pnpm lint` acusaria |
| 13 | Os limites por pasta da cobertura (NFR-DMB-15) entram como opção nova de `definePackageConfig` em `vitest.shared.ts` (por exemplo `coverageThresholdsByGlob`) | LC-27. Mantém um ponto único de configuração |

## 3. Requisitos e componentes cobertos

| Componente | Regras e requisitos | Passos |
|---|---|---|
| LC-16 tipos de valor | SH-01, SH-02, CY-04 | 2 |
| LC-20 erros | SH-12, NFR-DMB-09 | 3 |
| LC-17 paginação e cursor | SH-03 a SH-06, NFR-DMB-11 | 4 |
| LC-18 relógio, LC-19 ids | SH-10, SH-11, CU-10 | 5 |
| LC-09 `Logger` | SH-07 a SH-09, P9, P10, NFR-DMB-06 a 08 | 6 |
| LC-26 `cycles` | CY-01 a CY-10, P11, NFR-DMB-01, 12 a 15, US-4.2 #2 a #5 | 7 |
| LC-24 `customers` | CU-01 a CU-15, P16, NFR-DMB-09, 19, US-4.2 #1 | 8, 9 |
| LC-23 dublês e geradores | P14, PBT-07 | 9 |
| LC-21, LC-22 esquema e migration | NFR-DMB-04 | 10 |
| LC-25 persistência | P12, NFR-DMB-05 | 11 |
| LC-29 integração | P13, NFR-DMB-20 | 12 |
| LC-28 fronteiras | P15, NFR-DMB-18 | 13 |
| LC-27 cobertura | NFR-DMB-15 | 14 |
| LC-30 parâmetro | NFR-DMB-12, `infrastructure-design.md` seção 3.1 | 15 |

## 4. Testes de propriedade (PBT)

| Propriedade | Arquivo previsto | Passo |
|---|---|---|
| P-01 a P-06 | `src/cycles/cycle-calculator.property.test.ts` | 7 |
| P-07, P-08 | `src/cycles/capture-date.property.test.ts` | 7 |
| P-09, P-10 | `src/shared/pagination/cursor.property.test.ts` | 4 |
| P-11 | `src/customers/due-day.property.test.ts` | 8 |
| P-12, P-13 | `src/shared/logging/logger.property.test.ts` | 6 |
| P-14, P-15, P-16 | `src/customers/customer-service.property.test.ts` | 9 |
| P-17 | `src/customers/customer-query-service.property.test.ts` | 9 |
| P-18 | `src/shared/ids/id-generator.property.test.ts` | 5 |
| NFR-DMB-09 (mensagem sem valor) | `src/customers/register-customer-input.property.test.ts` | 8 |
| NFR-DMB-13 (`loadCycleConfig`) | `src/cycles/load-cycle-config.property.test.ts` | 7 |

Cada arquivo de propriedade tem um `*.test.ts` de exemplos ao lado (PBT-10). Os geradores novos ficam em `src/shared/testing/generators.ts` (PBT-07). Semente por `FC_SEED` (PBT-08, U1).

## 5. Passos

Caminhos relativos à raiz do repositório.

### Passo 1: Dependências
- [x] Consultar as versões de `date-fns`, `date-fns-tz`, `uuid`, `pino`, `zod`, `pg`, `@types/pg` e `@testcontainers/postgresql`
- [x] Instalar em `packages/domain`: produção (`date-fns`, `date-fns-tz`, `uuid`, `pino`, `zod`) e desenvolvimento (`pg`, `@types/pg`, `@testcontainers/postgresql`)
- [x] Conferir `pnpm-lock.yaml` atualizado e `pnpm run audit` passando

### Passo 2: Tipos de valor (LC-16)
- [x] `packages/domain/src/shared/values/cents.ts`, `iso-date.ts` (inclui `toSaoPauloDate`), `index.ts`
- [x] Testes de exemplo: limites de inteiro seguro, negativos, fração, `NaN`, 29 de fevereiro em ano bissexto e não bissexto, mês 13, ano fora de 1970 a 9999, mensagem sem valor

### Passo 3: Erros de domínio (LC-20)
- [x] `packages/domain/src/shared/errors/`: `invalid-cursor-error.ts`, `customer-conflict-error.ts` (com `reason`), `unknown-card-error.ts`, `invalid-reversal-error.ts`, `invalid-event-error.ts`, exportados pelo `index.ts`
- [x] Teste: `name` igual ao nome da classe e mensagens fixas

### Passo 4: Paginação e cursor (LC-17)
- [x] `packages/domain/src/shared/pagination/page.ts` (`PageRequest`, `Page`, `assertPageRequest`), `cursor.ts` (`encodeCursor`, `decodeCursor`), `index.ts`
- [x] Testes de exemplo e de propriedade (P-09, P-10)

### Passo 5: Relógio e ids (LC-18, LC-19)
- [x] `packages/domain/src/shared/time/clock.ts` (`Clock`, `createSystemClock`)
- [x] `packages/domain/src/shared/ids/id-generator.ts` (`IdGenerator`, `createUuidV7Generator`)
- [x] Testes de exemplo e P-18

### Passo 6: `Logger` (LC-09)
- [x] `packages/domain/src/shared/logging/allowed-keys.ts` (lista final do P9), `filter-entry.ts` (lista de permissão, corte de texto e de profundidade, `droppedKeys`), `create-logger.ts` (`pino` com `redact`, destino síncrono, `child`), `invocation-context.ts` (`withInvocationContext`), `index.ts`
- [x] Testes de exemplo: chave literal fora da lista com `@ts-expect-error`, referência circular e `BigInt` sem erro, `redact` com a lista de permissão desligada, contexto com e sem `_X_AMZN_TRACE_ID`, escrita síncrona
- [x] Testes de propriedade P-12 (sentinela `TITULAR-SENTINELA-LGPD`) e P-13

### Passo 7: Módulo `cycles` (LC-26)
- [x] `packages/domain/src/cycles/cycle-config.ts` (`CycleConfig`, `loadCycleConfig`), `cycle-calculator.ts` (`createCycleCalculator`, `Cycle`), `capture-date.ts` (`toCaptureDate`), `cycle-rule.ts` (`CycleRule`, `CYCLE_RULE_LABELS`), `index.ts`
- [x] Testes de exemplo: US-4.2 #2 a #5, tabelas das seções 1.2 a 1.5 de `business-logic-model.md` (S29, S30, S31, US-4.3 #2), entradas inválidas com `RangeError`, `loadCycleConfig` ausente, vazio, `0`, `21`, `7.5`
- [x] Testes de propriedade P-01 a P-08 e de `loadCycleConfig`
- [x] US-4.2 #2 a #5 marcados como implementados na seção 6

### Passo 8: Domínio de `customers` (LC-24)
- [x] `packages/domain/src/customers/due-day.ts` (`DueDay`, `DUE_DAYS`, `isDueDay`), `customer.ts` (tipos), `name-key.ts` (`normalizeNameKey`), `register-customer-input.ts` (esquema Zod e `parseRegisterCustomerInput`), `ports.ts` (`CustomerInvoicesPort`, `CustomerRepository`, `CustomerReadRepository`, `CustomerRegistrationUnitOfWork`), `customer-service.ts` (`createCustomerService`), `customer-query-service.ts` (`createCustomerQueryService`), `index.ts`
- [x] Testes de exemplo de `isDueDay` (US-4.2 #1), `normalizeNameKey` e da validação (CU-02 a CU-04). Propriedades P-11 e NFR-DMB-09
- [x] US-4.2 #1 marcado como implementado na seção 6

### Passo 9: Dublês e testes dos serviços de `customers` (LC-23)
- [x] `packages/domain/src/shared/testing/`: `in-memory-customer-store.ts` (repositório, leitura, unidade de trabalho que restaura o estado em caso de erro, `hasInvoices` configurável), `fixed-clock.ts`, `sequential-id-generator.ts`, `memory-log-writer.ts`, geradores novos em `generators.ts`, `index.ts` reexportando tudo
- [x] `packages/domain/package.json`: `exports["./testing"]` aponta para `src/shared/testing/index.ts`
- [x] Testes de exemplo do `registerCustomer` (CU-05 a CU-09, os dois tipos de `CustomerConflictError`, `created`, `updated`, `unchanged`), de `findByCardId` e do `CustomerQueryService` (cursor inválido, id fora do formato, última página)
- [x] Testes de propriedade P-14 a P-17

### Passo 10: Esquema e migration (LC-21, LC-22)
- [x] `packages/domain/src/shared/db/schema/customers.ts` (tabelas `customers` e `cards` com as restrições de NFR-DMB-04 e o índice) e exportação em `schema/index.ts`
- [x] `pnpm --filter @engine/domain db:generate` gera a primeira migration em `packages/domain/drizzle/` (SQL e `meta/`)
- [x] Conferir o SQL gerado: `UNIQUE (name_key)`, chave primária `card_id`, `CHECK` do vencimento, chave estrangeira, índice, `char_length` do nome
- [x] Atualizar `packages/domain/drizzle/README.md` com a migration da U2

### Passo 11: Persistência de `customers` (LC-25)
- [x] `packages/domain/src/customers/drizzle/customer-repository.ts` (`createDrizzleCustomerRepository`, inclui a leitura `CustomerReadRepository`), `customer-unit-of-work.ts` (`createDrizzleCustomerUnitOfWork(db, invoicesFactory)`), `index.ts`
- [x] Sem teste unitário com banco simulado. A cobertura deste passo vem do Passo 12 (fora da medição do `pnpm test`, ver Passo 14)

### Passo 12: Testes de integração (LC-29)
- [x] `packages/domain/vitest.integration.config.ts` (só `*.integration.test.ts`, tempo limite maior)
- [x] `packages/domain/src/shared/testing/postgres-container.ts` (PostgreSQL 17, migrations pelo migrador de `node-postgres`, `Db` sobre `pg`, mensagem clara sem Docker)
- [x] `packages/domain/src/customers/drizzle/customer-repository.integration.test.ts`: violação de cada restrição, desfazer a transação, duas chamadas simultâneas com o mesmo nome existente, lista paginada
- [x] Teste de contrato com os mesmos exemplos contra o repositório em memória (`*.test.ts`) e o do Drizzle (`*.integration.test.ts`), a partir de uma função de casos compartilhada
- [x] Script `test:integration` em `packages/domain/package.json` e tarefa sem cache no `turbo.json`. Script `test:integration` na raiz
- [x] Rodar `pnpm test:integration` uma vez com Docker

### Passo 13: Fronteiras entre módulos (LC-28)
- [x] Regras de P15 em `eslint.config.js` (por pasta de `packages/domain/src/`, e dublês proibidos fora de testes em todo o monorepo)
- [x] `packages/domain/src/shared/testing/lint-boundaries.test.ts`: roda o ESLint pela API sobre textos de exemplo e confere que cada importação proibida gera erro e que as permitidas passam

### Passo 14: Cobertura por pasta (LC-27)
- [x] `vitest.shared.ts`: opção de limites por padrão de arquivo
- [x] `packages/domain/vitest.config.ts`: 100% de linhas e ramos em `src/cycles/**`, 80% de linhas no restante. `src/customers/drizzle/**` e `src/shared/testing/**` fora da medição do `pnpm test` (cobertos pelo Passo 12)

### Passo 15: Contrato do parâmetro (LC-30)
- [x] `infra/lib/parameters.ts` (`closingOffsetParameterName`, `CLOSING_OFFSET_DEFAULT`, `CLOSING_OFFSET_ALLOWED_PATTERN`) e exportação no índice do `infra`, se existir
- [x] `infra/lib/parameters.test.ts` e `parameters.property.test.ts`: o padrão aceita exatamente os inteiros de 1 a 20, o valor inicial cumpre o padrão e `loadCycleConfig`, o nome segue a convenção para os dois `stage`

### Passo 16: Carga do bundle com o `Logger`
- [x] Fixture em `infra/lib/fixtures/` que importa `createLogger` e grava uma linha. Registro no `bundle-load.test.ts` (premissa 10)

### Passo 17: API pública do pacote
- [x] `packages/domain/src/index.ts` e `src/shared/index.ts` exportam `customers`, `cycles` e as pastas novas de `shared`. Os dublês ficam só em `@engine/domain/testing`

### Passo 18: Verificação
- [x] `pnpm install --frozen-lockfile`, `pnpm run audit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`
- [x] `pnpm exec turbo run test:coverage --force` com `TZ=UTC` e de novo com `TZ=America/Sao_Paulo` (premissa 5)
- [x] `pnpm test:integration`
- [x] `FC_SEED` fixo reproduz a mesma execução (amostra em um arquivo de propriedade)

### Passo 19: Documentação
- [x] `aidlc-docs/construction/domain-base/code/code-summary.md` (arquivos, rastreabilidade de regras, propriedades e histórias, ajustes, verificação)
- [x] `aidlc-docs/construction/domain-base/code/versions.md`
- [x] `README.md`: comando `pnpm test:integration` e requisito de Docker
- [x] Ajustes nos artefatos de desenho, se a geração mudar algum contrato (por exemplo a premissa 4 em `domain-entities.md`)

## 6. Rastreabilidade das histórias

| Critério | Implementado em | Situação |
|---|---|---|
| US-4.2 #1 (só 5, 10, 15, 20, 25) | Passo 8 (`isDueDay`, esquema Zod), Passo 10 (`CHECK`) | [x] |
| US-4.2 #2 (10/jan fecha em 03/jan) | Passo 7 | [x] |
| US-4.2 #3 (5/mar fecha em 26/fev ou 27/fev) | Passo 7 | [x] |
| US-4.2 #4 (5/jan fecha em 29/dez) | Passo 7 | [x] |
| US-4.2 #5 (parâmetro sem mudar o código) | Passo 7 (`loadCycleConfig`), Passo 15 (contrato do SSM) | [x] |

Histórias de outras unidades que usam este código continuam abertas até as unidades donas (US-4.1 e US-4.3 na U3, US-6.2 e US-6.6 na U6, RF-70 na U8).

## 7. Fora do escopo desta geração

| Item | Unidade |
|---|---|
| Implementação real de `CustomerInvoicesPort` | U3 |
| Criação do parâmetro no SSM e leitura nas Lambdas | U4, U5, U6 |
| Aplicação da migration no `dev` | Build and Test (depende de credenciais) |
| Comando `seed` | U8 |
| Teto e padrão de `limit` | U6 |
