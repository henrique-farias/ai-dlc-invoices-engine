# Resumo do Code Generation: U2 `domain-base`

Plano: `aidlc-docs/construction/plans/domain-base-code-generation-plan.md` (19 passos, todos concluídos). Código na raiz do repositório (`~/projects/ai-dlc-invoices-engine` no WSL). 73 arquivos criados e 17 alterados. Versões: `versions.md`.

## 1. Arquivos

Caminhos relativos a `packages/domain/`, salvo quando indicado.

### Código de produção

| Componente | Arquivos |
|---|---|
| LC-16 tipos de valor | `src/shared/values/cents.ts`, `iso-date.ts` (inclui `toSaoPauloDate`) |
| LC-20 erros | `src/shared/errors/domain-errors.ts` |
| LC-17 paginação e cursor | `src/shared/pagination/page.ts`, `cursor.ts` |
| LC-18 relógio | `src/shared/time/clock.ts` |
| LC-19 ids | `src/shared/ids/id-generator.ts` (inclui `isUuid`) |
| LC-09 `Logger` | `src/shared/logging/allowed-keys.ts`, `filter-entry.ts`, `create-logger.ts`, `invocation-context.ts` |
| LC-26 `cycles` | `src/cycles/cycle-config.ts`, `calendar.ts`, `capture-date.ts`, `cycle-calculator.ts`, `cycle-rule.ts` |
| LC-24 `customers` | `src/customers/due-day.ts`, `customer.ts`, `name-key.ts`, `register-customer-input.ts`, `ports.ts`, `customer-service.ts`, `customer-query-service.ts` |
| LC-25 persistência | `src/customers/drizzle/customer-repository.ts`, `customer-unit-of-work.ts` |
| LC-21 esquema | `src/shared/db/schema/customers.ts` |
| LC-22 migration | `drizzle/0000_customers_and_cards.sql`, `drizzle/meta/` |
| LC-30 parâmetro | `infra/lib/parameters.ts` |

Mais os `index.ts` de cada pasta.

### Testes e apoio

| Tipo | Arquivos |
|---|---|
| Exemplos (`*.test.ts`) | 13 arquivos em `src/shared`, `src/cycles`, `src/customers` e `infra/lib/parameters.test.ts` |
| Propriedades (`*.property.test.ts`) | 10 arquivos, ver seção 3 |
| Contrato | `src/customers/customer-repository.contract.test.ts` (em memória) e o mesmo contrato no teste de integração |
| Integração | `src/customers/drizzle/customer-repository.integration.test.ts`, `vitest.integration.config.ts` |
| Fronteiras | `src/shared/testing/lint-boundaries.test.ts` |
| Dublês (LC-23) | `src/shared/testing/in-memory-customer-store.ts`, `fixed-clock.ts`, `sequential-id-generator.ts`, `memory-log-writer.ts`, `customer-repository-contract.ts`, `postgres-container.ts`, `index.ts` |
| Carga do bundle | `infra/lib/fixtures/logger-handler.ts` |

### Arquivos alterados

| Arquivo | Mudança |
|---|---|
| `package.json` (raiz) | Script `test:integration` |
| `turbo.json` | Tarefa `test:integration` sem cache |
| `pnpm-workspace.yaml` | `allowBuilds` das três dependências nativas do Testcontainers em `false` |
| `pnpm-lock.yaml` | Dependências da U2 |
| `eslint.config.js` | Regras de fronteira (P15) e proibição dos dublês fora de testes |
| `vitest.shared.ts` | Opção `coverageThresholdsByGlob` |
| `README.md` | `pnpm test:integration`, Docker e dublês |
| `packages/domain/package.json` | Dependências, `test:integration`, `exports["./testing"]` para `src/shared/testing/index.ts` |
| `packages/domain/vitest.config.ts` | 100% de linhas e ramos em `src/cycles/**`. `src/customers/drizzle/**` fora da medição do `pnpm test` |
| `packages/domain/drizzle/README.md` | Tabela de migrations |
| `packages/domain/src/index.ts`, `src/shared/index.ts`, `src/shared/errors/index.ts`, `src/shared/db/schema/index.ts` | Exportações |
| `packages/domain/src/shared/testing/generators.ts` | Geradores da U2 (datas, instantes, `DueDay`, deslocamento, cursor, log, cadastro) |
| `infra/lib/index.ts` | Exporta `parameters` |
| `infra/lib/bundle-load.test.ts` | Fixture que carrega o `@engine/domain` e grava com o `Logger` |

## 2. Rastreabilidade

### História

| Critério | Implementado em | Verificado por |
|---|---|---|
| US-4.2 #1 | `isDueDay`, `registerCustomerInputSchema`, `CHECK` do banco | `register-customer-input.test.ts`, P-11, teste de integração do `CHECK` |
| US-4.2 #2, #3, #4 | `closingDateFor` | `cycle-calculator.test.ts` |
| US-4.2 #5 | `CycleConfig`, `loadCycleConfig`, `infra/lib/parameters.ts` | `cycle-calculator.test.ts` (parâmetro 5), `cycle-config.test.ts`, `parameters.test.ts` |

Também prontos para as unidades seguintes: S29, S30 e S31 (tabelas de `resolveCycle` e `toCaptureDate`), US-4.3 #2 (`advanceCycle`).

### Regras e requisitos

| Regras | Onde | Verificado por |
|---|---|---|
| SH-01, SH-02 | `values/` | `values.test.ts` |
| SH-03 a SH-06 | `pagination/` | `cursor.test.ts`, P-09, P-10 |
| SH-07 a SH-09, P9, P10 | `logging/` | `logger.test.ts`, P-12, P-13 |
| SH-10, SH-11 | `time/`, `ids/` | `clock.test.ts`, `id-generator.test.ts`, P-18 |
| SH-12, NFR-DMB-09 | Todas as mensagens de erro | `values.test.ts`, `capture-date.test.ts`, propriedade de `register-customer-input`, propriedade de `cycle-config` |
| CY-01 a CY-10, NFR-DMB-13, NFR-DMB-14 | `cycles/` | `cycle-calculator.test.ts`, `capture-date.test.ts`, `cycle-config.test.ts`, P-01 a P-08 |
| CU-01 a CU-15 | `customers/` | `customer-service.test.ts`, `customer-query-service.test.ts`, P-11, P-14 a P-17 |
| NFR-DMB-04, NFR-DMB-05, P12 | Esquema, migration, `drizzle/` | Teste de integração (restrições, desfazer, `FOR UPDATE`, cadastro simultâneo) |
| NFR-DMB-06, NFR-DMB-07, NFR-DMB-08 | `logging/` | `logger.test.ts` (circular, `BigInt`, escrita síncrona em processo separado, `redact` com a lista desligada) |
| NFR-DMB-15 | `vitest.config.ts` | `pnpm test:coverage`: `src/cycles` com 100% de linhas e de ramos |
| NFR-DMB-18, P15 | `eslint.config.js` | `lint-boundaries.test.ts` (25 casos), `pnpm lint` |
| NFR-DMB-19, P16 | `register-customer-input.ts` | `register-customer-input.test.ts` |
| NFR-DMB-20, P13 | `vitest.integration.config.ts`, `postgres-container.ts` | `pnpm test:integration` |
| NFR-DMB-12, LC-30 | `infra/lib/parameters.ts` | `parameters.test.ts`, `parameters.property.test.ts` |

## 3. Propriedades (PBT)

| Propriedade | Arquivo |
|---|---|
| P-01 a P-06 | `src/cycles/cycle-calculator.property.test.ts` |
| P-07, P-08 | `src/cycles/capture-date.property.test.ts` |
| P-09, P-10 | `src/shared/pagination/cursor.property.test.ts` |
| P-11 e NFR-DMB-09 | `src/customers/register-customer-input.property.test.ts` (o plano previa P-11 em `due-day.property.test.ts`, e ela ficou junto da validação do cadastro) |
| P-12, P-13 | `src/shared/logging/logger.property.test.ts` |
| P-14, P-15, P-16 | `src/customers/customer-service.property.test.ts` |
| P-17 | `src/customers/customer-query-service.property.test.ts` |
| P-18 | `src/shared/ids/id-generator.property.test.ts` |
| NFR-DMB-13 | `src/cycles/cycle-config.property.test.ts` |
| Padrão do SSM igual a `isValidClosingOffset` | `infra/lib/parameters.property.test.ts` |

P-14 foi escrita em duas partes. A ideia original ("repetir uma sequência qualquer deixa tudo `unchanged`") não vale quando a mesma sequência traz o mesmo cliente com vencimentos diferentes, porque a repetição troca o vencimento de volta. As duas partes são: (1) cada cadastro repetido logo em seguida deixa o mesmo estado e devolve `unchanged`, para qualquer sequência; (2) repetir a seed inteira, com um cadastro por cliente, devolve `unchanged` em tudo.

## 4. Ajustes em relação ao desenho

| # | Ajuste | Motivo |
|---|---|---|
| 1 | `CustomerQueryService` recebe `{ reader: CustomerReadRepository }` e não `{ db }` | Premissa 4 do plano. P-17 roda em memória |
| 2 | `toCaptureDate` recusa texto com mais de 64 caracteres | O texto vem do emissor. Limita a entrada da expressão regular (aviso `detect-unsafe-regex` do ESLint) |
| 3 | `resolveCycle` examina dois meses e devolve o terceiro sem conferir | O terceiro mês sempre contém a captura (seção 1.4 do `business-logic-model.md`). Evita um ramo inalcançável, que impediria os 100% de ramos. P-02 e P-03 conferem |
| 4 | `cycles` repete a lista de vencimentos (`CYCLE_DUE_DAYS`) | P15 só deixa `cycles` importar tipos de `customers`. Um teste confere que a lista é igual a `DUE_DAYS` |
| 5 | Datas abaixo de 1970 ou acima de 9999 lançam `RangeError` em `cycles` e em `toCaptureDate` | SH-02 limita `IsoDate` a esse intervalo |
| 6 | As expressões das regras de fronteira só pegam caminhos que sobem de pasta (`../`) | `shared/db/schema/customers.ts` tem o nome de um módulo e foi acusado pela primeira versão da regra |
| 7 | Os testes de `shared/aws` continuam livres da regra do AWS SDK | Eles montam clientes para conferir as fábricas, como na U1 |
| 8 | `ConfigError` de `loadCycleConfig` com mensagem em inglês, como o `loadDbConfig` da U1. As mensagens de `RangeError` dos módulos novos estão em português, como o exemplo do P16 | Segue o código vizinho de cada caso |
| 9 | Os nomes dos testes da U2 estão em português (RNF-TST-07). Os da U1 estão em inglês | A U1 não seguiu o RNF-TST-07. A troca nos testes da U1 fica como pendência |

## 5. Verificação (2026-12-10)

| Comando | Resultado |
|---|---|
| `pnpm install --frozen-lockfile` | Passa |
| `pnpm run audit` | Passa (5 `moderate` em dependências de desenvolvimento, ver `versions.md`) |
| `pnpm typecheck` | Passa |
| `pnpm lint` | Passa, sem erros. 12 avisos em `packages/domain` e 4 em `infra` (ver seção 6) |
| `pnpm format:check` | Passa |
| `TZ=UTC pnpm exec turbo run test:coverage --force` | Passa. `packages/domain`: 266 testes, 99,12% de linhas, `src/cycles` com 100% de linhas e de ramos. `infra`: 45 testes, 98,21% de linhas |
| `TZ=America/Sao_Paulo` no mesmo comando (`domain` e `infra`) | Passa, com os mesmos números (premissa 5) |
| `pnpm test:integration` | Passa: 14 testes com PostgreSQL 17 no Docker, cerca de 35 segundos |
| `FC_SEED=1234567` em `cycle-calculator.property.test.ts` | Duas execuções passam com a mesma semente. A reprodução por semente em si é provada pelo teste da U1 (`vitest-setup.property.test.ts`) |

## 6. Avisos do ESLint

Todos do `eslint-plugin-security`, sem risco, e nenhuma regra foi desligada:

- `detect-object-injection` em índices de objetos montados no próprio código: o mapa de mensagens de `CustomerConflictError`, `target[level]` do `Logger`, o acesso à variável em `loadCycleConfig`. Também nos testes.
- `detect-unsafe-regex` na expressão de `toCaptureDate`. Ela não tem quantificador aninhado sobre o mesmo trecho, e a entrada tem no máximo 64 caracteres (ajuste 2).
- `detect-non-literal-regexp` nos testes de `infra/lib/parameters`, que montam a expressão a partir da constante do contrato.
- Os avisos que já existiam na U1 (`migrate-lib.ts`, `migrate.ts`, `data-stack.ts`, um teste).

## 7. Conformidade com as extensões

| Regra | Situação |
|---|---|
| Security Baseline, Resiliency Baseline | Desabilitadas, não verificadas |
| PBT-02 (ida e volta) | Atendida: P-09, P-13 |
| PBT-03 (invariantes) | Atendida: P-01, P-02, P-04, P-05, P-08, P-10, P-11, P-12, P-15, P-16, P-17, P-18 |
| PBT-04 (idempotência) | Atendida: P-14 |
| PBT-05 (oracle) | Atendida: P-03 (busca dia a dia), P-07 (deslocamento fixo de -03:00) |
| PBT-06 (stateful) | N/A nesta unidade. P-15 aplica sequências de comandos sobre o repositório em memória |
| PBT-07 (geradores) | Atendida: `src/shared/testing/generators.ts`, exportados por `@engine/domain/testing` |
| PBT-08 (semente) | Atendida pela configuração da U1 (`FC_SEED`) |
| PBT-09 | Atendida pela U1 |
| PBT-10 (testes complementares) | Atendida: todo arquivo de propriedade tem exemplos ao lado. O teste de contrato roda os mesmos exemplos nos dois repositórios |

## 8. Pendências para outras etapas

| Item | Onde |
|---|---|
| Implementação real de `CustomerInvoicesPort` e a corrida entre a troca do vencimento e a primeira fatura | U3 |
| Criação do parâmetro `closing-offset-days` e leitura nas Lambdas | U4, U5, U6 |
| `pnpm db:migrate --stage dev` com a migration da U2 | Build and Test (depende das credenciais da conta) |
| Nomes dos testes da U1 em português (RNF-TST-07) | A decidir |
