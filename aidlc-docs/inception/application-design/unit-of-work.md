# Unidades de trabalho

Base: `plans/unit-of-work-plan.md` (respostas Q1 a Q9 e Follow-up 1 a 3), `application-design/` e `stories.md`.

Este projeto é um monólito modular em um monorepo pnpm. Cada unidade é um agrupamento lógico de módulos, apps e infraestrutura, entregue e testado em conjunto. Não há serviços independentes. Os apps (`apps/*`) são Lambdas que compartilham `packages/domain`.

## 1. Resumo

| # | Unidade | Papel | Histórias (primárias) | Onda |
|---|---|---|---|---|
| U1 | `foundation` | Monorepo, esqueleto dos pacotes, Drizzle e conexão, base do CDK, CI | nenhuma | 1 |
| U2 | `domain-base` | `shared`, `customers`, `cycles` | US-4.2 | 2 |
| U3 | `ledger-core` | `ledger` e `invoices` (alocação, total, leitura), `ApplyEventService`, parcelas, estornos, pendências | 16 histórias (E2, E3 sem US-3.4, E4 sem US-4.2) | 3 |
| U4 | `ingestion` | Webhook, verificação de assinatura, SQS com DLQ, consumidor | US-1.1 a US-1.3 | 4 |
| U5 | `closing` | `InvoiceClosingService`, `apps/closing-job`, agendamento | US-5.1 a US-5.3 | 4 |
| U6 | `query-api` | Rotas `/v1` de consulta, paginação, erros, Cognito e authorizer | US-3.4, US-6.1, US-6.2, US-6.3, US-6.4, US-6.6 | 4 |
| U7 | `web` | SPA React, S3 e CloudFront | US-6.5 | 4 |
| U8 | `simulation-seed` | `packages/simulation`, `apps/cli`, `apps/simulator` | RF-70 a RF-73 (sem histórias) | 5 |

Ordem de entrega (Q4 = A, Q5 = B, Follow-up 2 = A): U1, U2, U3 em sequência. Depois U4, U5, U6 e U7 em paralelo. U8 por último. A Seção 5 detalha as ondas.

Nomes em inglês e kebab-case (Q9 = A).

## 2. Definição das unidades

### U1 `foundation`

**Propósito:** deixar o repositório pronto para as demais unidades. Sem regra de negócio.

**Entrega**
- Raiz do monorepo: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint, Prettier, configuração do Vitest e da cobertura.
- Esqueleto dos pacotes e apps (`packages/domain`, `packages/simulation`, `apps/*`, `infra`), cada um com `package.json` e `tsconfig.json`, sem lógica.
- Drizzle: configuração, criação do cliente sobre a Data API do Aurora (em `packages/domain/src/shared/db`) e a pasta de migrations. As tabelas ficam nas unidades dos módulos donos (Follow-up 3 = B).
- CDK: app em `infra/`, `DataStack` (Aurora Serverless v2 com Data API, segredo e tópico SNS de alertas, sem KMS próprio) e convenções de nomes e etiquetas. Os parâmetros do SSM ficam com as unidades que os usam.
- CI no GitHub Actions: `tsc --noEmit`, ESLint, `prettier --check`, Vitest com cobertura, `pnpm audit` e `cdk synth`.

**Tabelas que cria:** nenhuma.

**Profundidade proposta:** Functional Design ignorado ou mínimo (sem regra de negócio). NFR Requirements documenta a stack, incluindo `fast-check` com Vitest (PBT-09). Infrastructure Design é a etapa principal.

### U2 `domain-base`

**Propósito:** núcleo compartilhado e os dois módulos sem dependência de outros módulos.

**Entrega**
- `packages/domain/src/shared`: tipos de valor (`Cents`, `IsoDate`), `Page` e `PageRequest`, `encodeCursor` e `decodeCursor`, `Clock`, `Logger` sem dados pessoais, erros de domínio, tipo `Db`.
- `packages/domain/src/customers`: `CustomerService`, `CustomerRepository`, `CustomerQueryService`, validação do dia de vencimento (5, 10, 15, 20 ou 25).
- `packages/domain/src/cycles`: `CycleCalculator` (`toCaptureDate`, `closingDateFor`, `resolveCycle`, `advanceCycle`) e `CycleConfig`.

**Tabelas que cria:** `customers` e `cards` (migrations).

**Histórias:** US-4.2. Fornece as funções de ciclo usadas por US-4.1, US-4.3 e US-5.x.

**Testes de propriedade candidatos:** `CycleCalculator` (datas e ciclos), `encodeCursor` e `decodeCursor` (ida e volta).

**Profundidade proposta:** Functional Design padrão (regras de ciclo, `CycleRule` final, fuso `America/Sao_Paulo`). Cobertura de 100% em ciclo (gate de qualidade do plano de execução).

### U3 `ledger-core`

**Propósito:** a parte de maior risco. Aplica um evento do emissor em uma transação e mantém lançamentos, faturas e pendências consistentes.

**Entrega**
- `packages/domain/src/ledger`: `starkEventSchema`, `ApplyEventService`, `ApprovedHandler`, `ReversalHandler`, `StatusChangeHandler`, `IgnoredHandler`, `PendingEventResolver`, `splitInstallments`, `allocateReversal`, `LedgerEntryRepository`, `ProcessedEventStore`, `PendingEventStore`, `LedgerTotalsAdapter`, `LedgerQueryService`, `PendingEventQueryService`.
- `packages/domain/src/invoices`: `InvoiceAllocator`, `InvoiceRepository`, `InvoiceQueryService`, `InvoiceTotalsPort` e a regra de total. `InvoiceClosingService` fica na U5.
- Portas: `CustomerLookupPort`, `CaptureDatePort`, `InvoiceAllocationPort`, `ApplyEventUnitOfWork`.
- Implementações em memória das portas para os testes unitários e de propriedade.

**Tabelas que cria:** `invoices` (com `closedTotalCents`), `ledger_entries`, `processed_events` e `pending_events` (migrations).

**Histórias:** US-2.1 a 2.7, US-3.1 a 3.3, US-4.1, US-4.3 a 4.7.

**Testes de propriedade candidatos:** `splitInstallments` (soma igual ao total), `allocateReversal` (ordem da última para a primeira parcela), `starkEventSchema` (ida e volta), idempotência de `applyEvent`, total da fatura independente do caminho.

**Profundidade proposta:** abrangente. É a unidade que resolve IA-01, IA-03, IA-04, IA-05, IA-07, os valores finais de `EntryStatus` e o significado de "fatura aberta atual" no crédito.

### U4 `ingestion`

**Propósito:** receber o webhook, enfileirar e consumir.

**Entrega**
- `apps/api`: fábrica da aplicação Fastify (`buildApp`), adaptador Lambda, registro de rotas e `starkWebhookRoute` com `verifySignature`.
- `StarkEventConsumer` (valida, ordena por `log.created`, chama `applyEvent`, devolve `batchItemFailures`) e `apps/consumer` com o composition root.
- `verifySignature` (ECDSA com a chave pública da Stark, IA-02).
- CDK: `IngestionStack` com API Gateway HTTP API, Lambda da API, fila SQS com DLQ, Lambda do consumidor, `ReportBatchItemFailures` e alarmes de DLQ.

**Tabelas que cria:** nenhuma.

**Histórias:** US-1.1, US-1.2, US-1.3.

**Testes de propriedade candidatos:** `verifySignature` (assinatura válida aceita, corpo alterado recusado), ordenação do lote.

**Profundidade proposta:** padrão. NFR Requirements resolve IA-02 (SDK da Stark ou verificação própria).

### U5 `closing`

**Propósito:** fechar as faturas vencidas, de forma idempotente.

**Entrega**
- `packages/domain/src/invoices`: `InvoiceClosingService.closeDueInvoices`, `markClosed` no `InvoiceRepository` (condicionado a `status = open`) e bloqueio de linha.
- `apps/closing-job`: handler, validação de `referenceDate`, data padrão (dia anterior em `America/Sao_Paulo`).
- CDK: `ClosingStack` com a Lambda e o EventBridge Scheduler (horário no IA-06).

**Tabelas que cria:** nenhuma. Se o Functional Design pedir colunas novas em `invoices`, a U5 adiciona a migration.

**Histórias:** US-5.1, US-5.2, US-5.3. Cobre também RF-40.

**Testes de propriedade candidatos:** fechamento idempotente (duas execuções dão o mesmo estado), total gravado igual à soma dos lançamentos.

**Profundidade proposta:** padrão.

### U6 `query-api`

**Propósito:** API de consulta somente leitura, com autenticação.

**Entrega**
- Rotas em `apps/api` (`GET /v1/customers`, `/v1/customers/{customerId}/invoices`, `/v1/invoices/{invoiceId}/entries`, `/v1/pending-reversals`) que chamam os `QueryService` das U2 e U3.
- `problemDetailsPlugin` (RFC 9457), paginação por cursor, teto de `limit`.
- Contrato HTTP da API (esquema das respostas), usado pela U7.
- CDK: `QueryApiStack` com Cognito (user pool, cliente e domínio do Hosted UI), JWT authorizer e rotas no HTTP API da U4.

**Tabelas que cria:** nenhuma.

**Histórias:** US-3.4, US-6.1 (backend), US-6.2, US-6.3, US-6.4 (API), US-6.6.

**Profundidade proposta:** padrão. Resolve o teto de `limit` no NFR Design.

### U7 `web`

**Propósito:** tela de consulta para o analista.

**Entrega**
- `apps/web`: SPA React em português, `AuthProvider`, `AuthCallback`, `apiClient`, `CustomersPage`, `InvoicesPage`, `EntriesPage`, `PendingReversalsPage`.
- Testes E2E no Playwright (escritos na U7, executados em Build and Test, Q8 = B).
- CDK: `WebStack` com S3 e CloudFront.

**Tabelas que cria:** nenhuma.

**Histórias:** US-6.5 (primária). Entrega a parte de tela de US-3.4, US-6.1, US-6.2, US-6.3, US-6.4 e US-6.6.

**Profundidade proposta:** mínima no Functional Design (sem regra de negócio, só telas e fluxo de navegação). Começa depois do Functional Design da U6, que fixa o contrato HTTP.

### U8 `simulation-seed`

**Propósito:** dados de teste e simulação de eventos.

**Entrega**
- `packages/simulation`: construtores de payload dos cenários e assinatura com chave de teste.
- `apps/cli`: comandos `seed` (clientes e cartões) e `simulate`.
- `apps/simulator`: Lambda de simulação, só fora de produção (RF-73).
- CDK: `SimulatorStack`, criada só quando o ambiente não é produção.

**Tabelas que cria:** nenhuma.

**Requisitos:** RF-70 a RF-73 (sem histórias, Q7 = B dos requisitos).

**Profundidade proposta:** mínima a padrão.

## 3. Estratégia de organização do código (greenfield)

- **Código de aplicação:** raiz do workspace, nunca em `aidlc-docs/`. A raiz é o diretório onde estão `tech-env.md` e `aidlc-docs/`.
- **Documentação das unidades:** `aidlc-docs/construction/{unit-name}/` (por exemplo, `aidlc-docs/construction/ledger-core/functional-design/`). Só Markdown.
- **Estrutura do repositório (Q7 = A do Application Design):**

```
packages/
  domain/src/shared/       U1 (db) e U2 (restante)
  domain/src/customers/    U2
  domain/src/cycles/       U2
  domain/src/invoices/     U3 (alocação, leitura) e U5 (fechamento)
  domain/src/ledger/       U3
  simulation/              U8
apps/
  api/                     U4 (base e webhook) e U6 (rotas de consulta)
  consumer/                U4
  closing-job/             U5
  simulator/               U8
  cli/                     U8
  web/                     U7
infra/                     U1 (DataStack), U4, U5, U6, U7, U8 (um stack por unidade)
```

- **Migrations:** `packages/domain` guarda a pasta de migrations criada na U1. Cada unidade adiciona as migrations das suas tabelas, em ordem de data (a ordem de entrega garante a ordem de criação).
- **Arquivos de build e configuração:** raiz do workspace.
- **Um stack CDK por unidade (Q7 = A):** `DataStack` (U1), `IngestionStack` (U4), `ClosingStack` (U5), `QueryApiStack` (U6), `WebStack` (U7), `SimulatorStack` (U8).

## 4. Decisões desta etapa

Estas escolhas completam as respostas do plano e podem ser alteradas na revisão.

| # | Decisão | Motivo |
|---|---|---|
| 1 | A U1 cria o esqueleto de todos os pacotes e apps, sem lógica | As unidades em paralelo (U4 a U7) encontram os pacotes prontos |
| 2 | A conexão Drizzle fica em `packages/domain/src/shared/db`, criada na U1. A U2 completa a `shared` | O Application Design põe `Db` e o cliente Drizzle em `shared`. A U1 vem antes da U2 |
| 3 | `invoices` é entregue em duas unidades: alocação e leitura na U3, fechamento na U5 | O fechamento é o único assunto de E5 e roda em Lambda própria. O restante é usado por `ApplyEventService` |
| 4 | `StarkEventConsumer` fica na U4, mesmo pertencendo ao módulo `ledger` | É a parte ligada à SQS (`batchItemFailures`, ordenação). A U3 entrega `starkEventSchema` e `ApplyEventService` |
| 5 | A U4 cria a fábrica do `apps/api` e o HTTP API no CDK. A U6 registra as rotas de consulta e o authorizer | A U4 é a primeira da onda 4 que precisa deles. Evita dois donos do mesmo arquivo de base |
| 6 | O Cognito fica na U6, e a U7 recebe os identificadores pelos parâmetros do SSM ou pelas saídas do stack | O authorizer depende do user pool. A SPA só consome |
| 7 | Os `QueryService` ficam nas unidades dos módulos (`CustomerQueryService` na U2, os demais na U3). A U6 só os expõe | Preserva a regra de Q6 = A: leitura por módulo |
| 8 | U1 e U8 não têm histórias. A U2 tem só a US-4.2 | As histórias vieram dos requisitos de negócio. A U1 é infraestrutura de repositório, e RF-70 a RF-73 não têm histórias |
| 9 | As profundidades por unidade são propostas, e cada etapa da unidade confirma | O plano de execução diz "profundidade mínima para unidades sem regra de negócio" |

## 5. Ordem de entrega (ondas)

| Onda | Unidades | Modo | Motivo |
|---|---|---|---|
| 1 | U1 `foundation` | Sequencial | Todas dependem do monorepo, do Drizzle e da base do CDK |
| 2 | U2 `domain-base` | Sequencial | `ledger-core` usa `shared`, `customers` e `cycles` |
| 3 | U3 `ledger-core` | Sequencial | U4, U5 e U6 dependem do domínio e do esquema |
| 4 | U4 `ingestion`, U5 `closing`, U6 `query-api`, U7 `web` | Paralelo (Q5 = B) | Cada uma só depende de U1 a U3, com as ressalvas da matriz de dependências (U6 depende da U4 para o HTTP API, U7 do contrato da U6) |
| 5 | U8 `simulation-seed` | Sequencial | Usa o webhook da U4 e o `starkEventSchema` da U3 |

Depois da última unidade, Build and Test roda uma vez e executa os testes de integração (Testcontainers), de contrato e E2E (Playwright), que ficam fora das unidades (Q8 = B).

## 6. Itens carregados para a Construction

| Item | Unidade e etapa |
|---|---|
| IA-01 formato de `installmentCount` | U3, Functional Design |
| IA-03 estorno parcial, de valor 0 e negativos | U3, Functional Design |
| IA-04 `canceled` e `confirmed` antes do `approved` (e a rota `pending-reversals`) | U3, Functional Design |
| IA-05 total negativo de fatura | U3, Functional Design |
| IA-07 `denied` e `updated` com `cardId` desconhecido, e onde registrar `log.id` de eventos sem lançamento | U3, Functional Design |
| Valores finais de `EntryStatus` e significado de "fatura aberta atual" no crédito | U3, Functional Design |
| Valores finais de `CycleRule` | U2, Functional Design |
| IA-02 SDK da Stark e verificação ECDSA | U4, NFR Requirements |
| PBT-09 `fast-check` com Vitest na stack | U1, NFR Requirements |
| Padrão de bloqueio de linha | U3 e U5, NFR Design |
| Teto de `limit` | U6, NFR Design |
| `ReportBatchItemFailures` e DLQ | U4, Infrastructure Design |
| IA-06 horário do agendamento do fechamento | U5, Infrastructure Design |
| Rota e Lambda de simulação, seed (RF-70 a RF-73) | U8, Infrastructure Design e Code Generation |

## 7. Validação

| Verificação | Resultado |
|---|---|
| Toda história (US-1.1 a US-6.6) atribuída a uma unidade primária | Sim, 30 de 30 (ver `unit-of-work-story-map.md`) |
| RF-40 e RF-70 a RF-73 atribuídos | Sim (U5 e U8) |
| Todo módulo de domínio e todo app tem unidade dona | Sim |
| Cada tabela é criada por uma só unidade | Sim (U2: `customers`, `cards`. U3: `invoices`, `ledger_entries`, `processed_events`, `pending_events`) |
| Grafo de dependências entre unidades acíclico | Sim (ver `unit-of-work-dependency.md`) |
| Respostas Q1 a Q9 e Follow-up 1 a 3 refletidas | Sim (Seções 1, 3 e 5) |
| Extensões | Security e Resiliency desabilitadas, sem verificação. PBT-01 no Functional Design de cada unidade com função pura (U2, U3, U4, U5), PBT-09 na U1 |
