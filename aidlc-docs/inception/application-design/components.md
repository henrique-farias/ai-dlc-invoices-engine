# Componentes

Base: `requirements.md`, `stories.md`, `tech-env.md` e as respostas de `plans/application-design-plan.md` (Q1 a Q8).

Escopo: componentes, responsabilidades e interfaces. Assinaturas completas estão em `component-methods.md`. Regras de negócio detalhadas ficam no Functional Design.

## 1. Estrutura do repositório (Q7 = A)

```
packages/
  domain/                 código de domínio compartilhado pelas Lambdas
    src/customers/
    src/cycles/
    src/invoices/
    src/ledger/           inclui o subcomponente event-inbox
    src/shared/           núcleo compartilhado, sem regra de negócio
  simulation/             construtores de payload e assinatura de teste (RF-71, RF-72)
apps/
  api/                    Lambda da API (Fastify): webhook e consultas
  consumer/               Lambda do consumidor da SQS
  closing-job/            Lambda do job de fechamento
  simulator/              Lambda do endpoint de simulação (só fora de produção, Q8 = A)
  cli/                    comandos seed e simulate (RF-70, RF-71)
  web/                    SPA React
infra/                    AWS CDK
```

Itens além da lista da Q7: `apps/simulator` decorre da Q8 = A. `packages/simulation` e `apps/cli` existem porque a simulação por script (RF-71) e pelo endpoint (RF-72) usam os mesmos payloads e a mesma assinatura de teste, e o seed (RF-70) precisa de um ponto de execução. Confirmar no Units Generation.

## 2. Módulos de domínio

Regra de dependência: um módulo não importa o código de outro módulo para chamá-lo. Cada módulo declara em `ports.ts` as interfaces de que precisa (ports), e o composition root de cada Lambda liga a implementação. Só tipos de valor (`IsoDate`, `Cents`, `Cycle`, `DueDay`) são importados diretamente do módulo dono. Detalhes em `component-dependency.md`.

### 2.1 `customers` (Q1 = A)

**Propósito:** dono do cadastro de clientes e cartões.

**Responsabilidades**
- Guardar clientes (nome, dia de vencimento) e cartões (`cardId` para cliente).
- Validar o dia de vencimento: 5, 10, 15, 20 ou 25 (US-4.2).
- Buscar o cliente a partir de `cardId` (RF-06).
- Listar e consultar clientes para a API (RF-51).
- Cadastrar clientes pelo seed (RF-70). Não há tela de cadastro.

**Subcomponentes**

| Subcomponente | Papel |
|---|---|
| `CustomerService` | `registerCustomer`, `findByCardId` |
| `CustomerRepository` | Persistência (escrita e busca por chave) |
| `CustomerQueryService` | Leitura paginada para a API (Q6 = A) |

**Dados que possui:** tabelas `customers` e `cards`.

### 2.2 `cycles` (Q4 = A)

**Propósito:** cálculo puro de datas e ciclos. Sem acesso ao banco e sem estado.

**Responsabilidades**
- Converter `purchase.created` (UTC) em data de captura em `America/Sao_Paulo` (RF-32).
- Calcular a data de fechamento a partir do vencimento, com o parâmetro global `closingOffsetDays` (padrão 7, RF-31).
- Determinar o ciclo (vencimento, fechamento, início) que contém uma data de captura para um dia de vencimento.
- Avançar ciclos (parcela N cai no N-ésimo ciclo seguinte, RF-33).

**Subcomponentes:** `CycleCalculator` (funções puras, criado por `createCycleCalculator({ closingOffsetDays })`).

**Dados que possui:** nenhum.

### 2.3 `invoices` (Q4 = A, Q5 = A)

**Propósito:** dono do estado da fatura: criação, alocação de lançamentos, fechamento e total.

**Responsabilidades**
- Criar a fatura no primeiro lançamento do ciclo (RF-30).
- Alocar débitos e parcelas na fatura do ciclo correto, aplicando o deslocamento para a próxima fatura aberta quando o ciclo já fechou (RF-33, RF-38).
- Alocar créditos na fatura da parcela abatida, ou na fatura aberta atual quando ela já fechou (RF-35).
- Fechar faturas com `closeDueInvoices` e gravar o total no fechamento (RF-41, RF-42, Q5 = A).
- Informar o total: calculado na leitura para fatura aberta, valor gravado para fatura fechada (RF-39).

**Subcomponentes**

| Subcomponente | Papel |
|---|---|
| `InvoiceAllocator` | Implementa `InvoiceAllocationPort` (`allocateDebits`, `allocateCredit`) |
| `InvoiceClosingService` | `closeDueInvoices(referenceDate)` |
| `InvoiceRepository` | Persistência, com bloqueio de linha para fechar e alocar |
| `InvoiceQueryService` | Leitura paginada e total (Q6 = A) |

**Dados que possui:** tabela `invoices`.

**Porta que declara:** `InvoiceTotalsPort` (soma de lançamentos por fatura), implementada pelo `ledger`.

### 2.4 `ledger` (Q2 = A, Q3 = A)

**Propósito:** dono dos lançamentos e da aplicação de eventos do emissor.

**Responsabilidades**
- Validar e interpretar o evento Stark (schema Zod, RF-04, RF-25).
- Orquestrar a aplicação de um evento em uma transação (`ApplyEventService`, Q3 = A).
- Gerar lançamentos de débito, parcelas e créditos de estorno (RF-20 a RF-23, RF-33, RF-34).
- Garantir idempotência por `provider` + `log.id` (RF-10, RF-11).
- Guardar estornos pendentes e aplicá-los quando a compra chega (RF-26 a RF-29).
- Informar à `invoices` a soma de lançamentos por fatura.

**Subcomponentes**

| Subcomponente | Papel |
|---|---|
| `starkEventSchema` | Schema Zod do evento, com `installmentCount` padrão 1 |
| `StarkEventConsumer` | Valida, ordena por `log.created`, chama `applyEvent`, devolve `batchItemFailures` (RF-04, RF-05) |
| `ApplyEventService` | Orquestrador de um evento, uma transação por evento |
| Handlers de evento | `ApprovedHandler`, `ReversalHandler`, `StatusChangeHandler`, `IgnoredHandler` |
| `PendingEventResolver` | Aplica pendentes de uma compra depois do `approved` |
| Funções puras | `splitInstallments`, `allocateReversal` |
| `LedgerEntryRepository` | Persistência dos lançamentos |
| `event-inbox` | `ProcessedEventStore` (eventos processados) e `PendingEventStore` (pendências) |
| `LedgerTotalsAdapter` | Implementa `InvoiceTotalsPort` |
| `LedgerQueryService` | Lançamentos de uma fatura, paginados |
| `PendingEventQueryService` | Estornos pendentes, paginados |

**Dados que possui:** tabelas `ledger_entries`, `processed_events` e `pending_events`.

**Portas que declara (consome):** `CustomerLookupPort`, `CaptureDatePort`, `InvoiceAllocationPort`, `ApplyEventUnitOfWork`.

### 2.5 `shared` (núcleo compartilhado)

Sem regra de negócio. Contém: tipos de valor (`Cents`, `IsoDate`), `Page` e `PageRequest`, codificação de cursor, `Clock`, `Logger` (sem dados pessoais), o tipo `Db` (cliente ou transação Drizzle), erros de domínio (`UnknownCardError`, `InvalidReversalError`, `InvalidEventError`) e criação do cliente Drizzle.

## 3. Componentes de borda

| Componente | Local | Responsabilidade | Chama |
|---|---|---|---|
| `starkWebhookRoute` | `apps/api` | Verifica `Digital-Signature` sobre o corpo bruto, enfileira na SQS, responde 200 ou 401 (RF-01 a RF-03) | `verifySignature` (injetado), SQS |
| Rotas de consulta | `apps/api` | Expõem `/v1` somente leitura (RF-50 a RF-52) | `CustomerQueryService`, `InvoiceQueryService`, `LedgerQueryService`, `PendingEventQueryService` |
| `problemDetailsPlugin` | `apps/api` | Erros em `application/problem+json` (RFC 9457) | n/a |
| Handler do consumidor | `apps/consumer` | Liga as dependências e expõe `StarkEventConsumer` como Lambda | `ApplyEventService` |
| Handler do fechamento | `apps/closing-job` | Valida `referenceDate`, aplica o padrão de data e chama o fechamento (RF-40) | `InvoiceClosingService` |
| Endpoint de simulação | `apps/simulator` | Gera o payload do cenário, assina com chave de teste e envia ao webhook (RF-72). Não existe em produção (RF-73) | `packages/simulation` |
| `seed` e `simulate` | `apps/cli` | Seed de clientes (RF-70) e simulação por linha de comando (RF-71) | `CustomerService`, `packages/simulation` |
| Tela web | `apps/web` | SPA somente leitura, em português (RF-60 a RF-64) | API `/v1` |

### Telas e rotas da SPA (`apps/web`)

| Rota | Tela | Conteúdo |
|---|---|---|
| `/callback` | `AuthCallback` | Conclui o login do Cognito Hosted UI |
| `/customers` | `CustomersPage` | Lista de clientes |
| `/customers/$customerId/invoices` | `InvoicesPage` | Faturas do cliente, com status e total |
| `/invoices/$invoiceId/entries` | `EntriesPage` | Lançamentos, com data de captura e regra de ciclo |
| `/pending-reversals` | `PendingReversalsPage` | Estornos pendentes |

Componentes de apoio: `AuthProvider` (token do Cognito), `apiClient` (JWT em cada chamada, tratamento de `problem+json`). Cliente, fatura e lançamentos ficam a 2 cliques da lista de clientes, dentro do limite de 3 (RF-61).

## 4. Decisões aplicadas

| Pergunta | Decisão | Efeito no desenho |
|---|---|---|
| Q1 = A | Módulo `customers` | Cadastro isolado, sem dependência circular |
| Q2 = A | `event-inbox` dentro do `ledger` | Eventos processados e pendências com o ledger, na mesma transação |
| Q3 = A | `ApplyEventService` no `ledger` | Uma transação por evento. Consumidor fino |
| Q4 = A | `invoices.closeDueInvoices` | `cycles` fica puro |
| Q5 = A | Total na leitura (aberta) e gravado no fechamento | Coluna `closedTotalCents` em `invoices`, nula enquanto aberta |
| Q6 = A | `*QueryService` por módulo | Leitura separada dos repositórios de escrita |
| Q7 = A | Monorepo pnpm | Estrutura da seção 1 |
| Q8 = A | Lambda e rota separadas para simulação | `apps/simulator`, criada no CDK só fora de produção |
