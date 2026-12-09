# Application Design: Motor de faturas de cartão de crédito

Consolida `components.md`, `component-methods.md`, `services.md` e `component-dependency.md`. Os quatro documentos têm o detalhe. Aqui ficam o resumo, a rastreabilidade e as verificações.

Base: `requirements.md`, `stories.md`, `tech-env.md` e as respostas de `plans/application-design-plan.md`.

## 1. Resumo da arquitetura

Monólito modular em `packages/domain`, com quatro módulos e um núcleo compartilhado, usado por três Lambdas principais (API, consumidor, job de fechamento), uma Lambda de simulação só fora de produção e uma SPA.

| Módulo | Dono de | Não faz |
|---|---|---|
| `customers` | Clientes, cartões, dia de vencimento, busca por `cardId` | Calcular ciclo ou fatura |
| `cycles` | Cálculo de data de captura, fechamento e ciclo (puro) | Acessar banco |
| `invoices` | Faturas, alocação de lançamentos, fechamento, total | Gravar lançamentos |
| `ledger` | Lançamentos, evento Stark, `ApplyEventService`, `event-inbox` (processados e pendentes) | Decidir a fatura (pede à `invoices`) |

Estrutura do repositório (Q7 = A): `packages/domain`, `packages/simulation`, `apps/api`, `apps/consumer`, `apps/closing-job`, `apps/simulator`, `apps/cli`, `apps/web` e `infra`.

## 2. Decisões

| Tema | Decisão | Origem |
|---|---|---|
| Dono do cadastro | Módulo `customers` | Q1 = A |
| Eventos processados e pendências | `event-inbox` no `ledger` | Q2 = A |
| Orquestração de um evento | `ApplyEventService` no `ledger`, uma transação por evento | Q3 = A |
| Fechamento | `invoices.closeDueInvoices`. `cycles` puro | Q4 = A |
| Total da fatura | Aberta: soma na leitura. Fechada: valor gravado no fechamento | Q5 = A |
| Leitura | `*QueryService` por módulo | Q6 = A |
| Repositório | Monorepo pnpm | Q7 = A |
| Simulação | Lambda e rota separadas, fora de produção | Q8 = A |

## 3. Fluxo principal

Stark envia o webhook. `apps/api` verifica a assinatura e enfileira o corpo bruto. `apps/consumer` valida, ordena por `log.created` e chama `ApplyEventService`. O serviço registra o `log.id`, busca o cliente, calcula as parcelas, pede à `invoices` a fatura de cada parcela, grava os lançamentos e aplica os pendentes, tudo em uma transação. O job de fechamento fecha as faturas vencidas e grava o total. A API de consulta e a tela web leem pelos `QueryService`. Diagramas em `component-dependency.md`.

## 4. Decisões de desenho tomadas nesta etapa

Estas escolhas não estavam nas perguntas e decorrem das respostas. Podem ser alteradas na revisão.

| # | Decisão | Motivo |
|---|---|---|
| 1 | Pasta `shared` dentro de `packages/domain`, sem regra de negócio (tipos de valor, paginação, `Clock`, `Logger`, erros, `Db`) | Evita duplicar tipos entre módulos |
| 2 | Cada módulo declara em `ports.ts` o que consome. O composition root liga. `invoices` declara `InvoiceTotalsPort`, implementada pelo `ledger` | Evita ciclo entre `ledger` e `invoices` |
| 3 | `ApplyEventUnitOfWork` entrega um `ApplyEventScope` com repositórios e portas ligados à mesma transação | Garante uma transação por evento sem repassar `tx` a cada método |
| 4 | Fechamento em uma transação por fatura. Falha em uma não impede as outras | Reexecução segura, resultado parcial visível |
| 5 | Data de referência padrão do job: dia anterior em `America/Sao_Paulo` | O agendamento roda depois da meia-noite, quando o dia de fechamento já terminou (RF-41). Parte do IA-06 |
| 6 | `apps/simulator` assina e envia ao webhook do mesmo ambiente. A chave pública de teste fica no SSM fora de produção | O caminho de código da simulação é o mesmo da produção |
| 7 | `packages/simulation` e `apps/cli` além da lista da Q7 | Simulação por script e por endpoint compartilham payloads e assinatura. O seed precisa de um ponto de execução |
| 8 | Rota `GET /v1/pending-reversals` | Nome alinhado a RF-28. Pode mudar se o IA-04 incluir `canceled` e `confirmed` |
| 9 | `CycleRule` e `EntryStatus` são listas provisórias | Valores finais no Functional Design |

## 5. Rastreabilidade das histórias

Cada história do `stories.md` mapeada a componente e método.

| História | Componente e método |
|---|---|
| US-1.1 | `starkWebhookRoute`, `verifySignature` |
| US-1.2 | `StarkEventConsumer`, `starkEventSchema`, `UnknownCardError` lançado pelo `ApplyEventService` |
| US-1.3 | `StarkEventConsumer` (ordenação por `log.created`) |
| US-2.1 | `ApplyEventService.applyEvent`, `ApprovedHandler`, `splitInstallments`, `LedgerEntryRepository.insertMany` |
| US-2.2 | `ProcessedEventStore.tryRegister`, constraint `UNIQUE` |
| US-2.3 | `ApprovedHandler` (sem uso de `endToEndId` como chave) |
| US-2.4 | `ReversalHandler`, `allocateReversal`, `InvoiceAllocationPort.allocateCredit`, `InvalidReversalError` |
| US-2.5 | `StatusChangeHandler`, `LedgerEntryRepository.updateStatusByPurchaseId` |
| US-2.6 | `IgnoredHandler`, `ProcessedEventStore.tryRegister` |
| US-2.7 | `starkEventSchema` (aceita negativos), regra de total no Functional Design |
| US-3.1 | `ReversalHandler`, `PendingEventStore.save` |
| US-3.2 | `PendingEventResolver.resolveForPurchase`, chamado pelo `ApprovedHandler` |
| US-3.3 | `StatusChangeHandler`, `PendingEventStore.save` |
| US-3.4 | `PendingEventQueryService.listPendingReversals`, `GET /v1/pending-reversals`, `PendingReversalsPage` |
| US-4.1 | `CycleCalculator.toCaptureDate` e `resolveCycle`, `InvoiceAllocationPort.allocateDebits` |
| US-4.2 | `CycleCalculator.closingDateFor`, `CycleConfig.closingOffsetDays`, `CustomerService.registerCustomer` |
| US-4.3 | `splitInstallments`, `allocateDebits`, `CycleCalculator.advanceCycle`, `starkEventSchema` (`installmentCount` padrão 1) |
| US-4.4 | `allocateReversal` |
| US-4.5 | `InvoiceAllocationPort.allocateCredit` |
| US-4.6 | `InvoiceAllocationPort.allocateDebits` (deslocamento para fatura aberta) |
| US-4.7 | `InvoiceTotalsPort.sumByInvoiceIds`, `LedgerTotalsAdapter`, `InvoiceQueryService` |
| US-5.1 | `apps/closing-job`, `InvoiceClosingService.closeDueInvoices` |
| US-5.2 | `createClosingJobHandler` (validação de `referenceDate`) |
| US-5.3 | `InvoiceRepository.markClosed` (condicionado a `status = open`), bloqueio de linha |
| US-6.1 | JWT authorizer (Infrastructure Design), `AuthProvider` e `AuthCallback` na SPA, API somente leitura |
| US-6.2 | `CustomerQueryService.listCustomers`, `GET /v1/customers`, `CustomersPage` |
| US-6.3 | `InvoiceQueryService.listByCustomer`, `GET /v1/customers/{customerId}/invoices`, `InvoicesPage` |
| US-6.4 | `LedgerQueryService.listEntriesByInvoice`, `GET /v1/invoices/{invoiceId}/entries`, `EntriesPage` |
| US-6.5 | Rotas da SPA (2 cliques da lista de clientes aos lançamentos), E2E no Playwright |
| US-6.6 | `problemDetailsPlugin`, `Page`, `encodeCursor` e `decodeCursor` |

As 30 histórias (US-1.1 a US-6.6) têm componente e método.

## 6. Requisitos sem história

| Requisito | Componente |
|---|---|
| RF-70 (seed) | `apps/cli seed`, `CustomerService.registerCustomer` |
| RF-71 (simulação por script) | `apps/cli simulate`, `packages/simulation` |
| RF-72 e RF-73 (endpoint de simulação) | `apps/simulator`, não criado em produção pelo CDK |
| RF-40 (invocação manual) | `apps/closing-job` com `referenceDate` |

## 7. Verificações de completude e consistência

| Verificação | Resultado |
|---|---|
| Todo componente tem responsabilidade e interface | Sim (`components.md`, `component-methods.md`) |
| Toda história mapeada | Sim, 30 de 30 (seção 5) |
| Grafo de dependências acíclico | Sim. O ciclo potencial `ledger`/`invoices` é rompido por `InvoiceTotalsPort` |
| Cada tabela tem um único módulo dono | Sim (`component-dependency.md`, seção 6) |
| Ponto único de transação por evento | Sim, `ApplyEventService` (`services.md`, seção 2.5) |
| Respostas Q1 a Q8 refletidas | Sim (seção 2) |
| Diagramas Mermaid validados, com alternativa em texto | Sim (IDs alfanuméricos, rótulos sem caracteres especiais) |
| Regras de negócio detalhadas fora desta etapa | Sim, adiadas ao Functional Design |

## 8. Conformidade com extensões

| Extensão | Situação |
|---|---|
| Security Baseline | Desabilitada, não verificada |
| Resiliency Baseline | Desabilitada, não verificada |
| PBT-01 | A cumprir no Functional Design (conforme o plano). O desenho isola as funções puras candidatas (`splitInstallments`, `allocateReversal`, `CycleCalculator`, parse do evento Stark) e permite testar `ApplyEventService` e o fechamento com dependências em memória |
| PBT-09 | Atendida (`fast-check` com Vitest). Documentação como dependência no NFR Requirements |
| PBT-02 a PBT-08, PBT-10 | N/A nesta etapa (Code Generation e Build and Test) |

## 9. Itens carregados para as próximas etapas

| Item | Etapa |
|---|---|
| IA-01, IA-03, IA-04, IA-05, IA-07 | Functional Design |
| Valores finais de `CycleRule` e `EntryStatus` | Functional Design |
| Significado exato de "fatura aberta atual" no crédito (ciclo de `referenceDate`) | Functional Design |
| IA-02 (SDK da Stark e ECDSA) | NFR Requirements |
| Teto de `limit` e padrão de bloqueio de linha | NFR Design |
| IA-06 (horário do agendamento), `ReportBatchItemFailures`, rota e Lambda de simulação, seed | Infrastructure Design |
| Decomposição em unidades e ordem de entrega | Units Generation |
