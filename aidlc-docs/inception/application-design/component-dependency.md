# Dependências entre componentes

## 1. Regras

1. O grafo de dependências entre módulos é acíclico.
2. Um módulo chama outro só por uma porta declarada no próprio módulo que chama. Só tipos de valor (`IsoDate`, `Cents`, `Cycle`, `DueDay`, `Customer`) são importados do módulo dono.
3. `invoices` não importa `ledger`. A soma de lançamentos chega por `InvoiceTotalsPort`, declarada em `invoices` e implementada em `ledger` (`LedgerTotalsAdapter`). Isso evita o ciclo entre `ledger` e `invoices`.
4. `cycles` não acessa banco e não depende de nenhum módulo.
5. Os apps (`apps/*`) dependem de `packages/domain`. Nenhum módulo de domínio depende de um app.
6. A ligação das portas com as implementações acontece só nos composition roots dos apps.

## 2. Matriz de dependências

Leitura: a linha usa a coluna. `P` = por porta injetada, `T` = só importa tipos, `D` = dependência direta, `-` = nenhuma.

### 2.1 Módulos de domínio

| Usa → / Módulo ↓ | `customers` | `cycles` | `invoices` | `ledger` | `shared` |
|---|---|---|---|---|---|
| `customers` | | - | - | - | D |
| `cycles` | - | | - | - | T |
| `invoices` | - | D (cálculo puro) | | - (porta `InvoiceTotalsPort`) | D |
| `ledger` | P (`CustomerLookupPort`) | P (`CaptureDatePort`) | P (`InvoiceAllocationPort`) | | D |

`invoices` usa `cycles` por chamada direta, porque `cycles` é puro e não tem estado. `ledger` usa as portas porque cada uma toca banco ou está na transação do evento.

### 2.2 Apps e pacotes

| App ou pacote | Usa |
|---|---|
| `apps/api` | `CustomerQueryService`, `InvoiceQueryService`, `LedgerQueryService`, `PendingEventQueryService`, SQS, `verifySignature` |
| `apps/consumer` | `StarkEventConsumer`, `ApplyEventService` e, no composition root, os quatro módulos |
| `apps/closing-job` | `InvoiceClosingService` |
| `apps/simulator` | `packages/simulation` |
| `apps/cli` | `CustomerService`, `packages/simulation` |
| `apps/web` | API `/v1` por HTTP |
| `packages/simulation` | Nenhum módulo de domínio. Só tipos do evento Stark |
| `infra` | Cria os recursos e liga cada app ao seu papel IAM |

## 3. Diagrama de dependências

```mermaid
flowchart TD
    Web["apps web"]
    Api["apps api"]
    Consumer["apps consumer"]
    Closing["apps closing-job"]
    Simulator["apps simulator"]
    Cli["apps cli"]
    Simulation["packages simulation"]

    subgraph Domain["packages domain"]
        Ledger["ledger"]
        Invoices["invoices"]
        Cycles["cycles"]
        Customers["customers"]
    end

    Web -->|HTTP JSON| Api
    Api -->|consultas| Ledger
    Api -->|consultas| Invoices
    Api -->|consultas| Customers
    Consumer -->|applyEvent| Ledger
    Closing -->|closeDueInvoices| Invoices
    Simulator --> Simulation
    Cli --> Simulation
    Cli -->|seed| Customers

    Ledger -->|CustomerLookupPort| Customers
    Ledger -->|CaptureDatePort| Cycles
    Ledger -->|InvoiceAllocationPort| Invoices
    Invoices -->|calculo de ciclo| Cycles
```

Todos os módulos usam também `shared`. A seta foi omitida para não poluir o diagrama. O `LedgerTotalsAdapter` (em `ledger`) implementa `InvoiceTotalsPort` (declarada em `invoices`) e é ligado no composition root, sem seta de código entre os módulos.

### Alternativa em texto

```
apps/web         -> apps/api (HTTP JSON)
apps/api         -> ledger, invoices, customers (somente consultas)
apps/consumer    -> ledger (applyEvent)
apps/closing-job -> invoices (closeDueInvoices)
apps/simulator   -> packages/simulation
apps/cli         -> packages/simulation, customers (seed)

ledger   -> customers (CustomerLookupPort)
ledger   -> cycles    (CaptureDatePort)
ledger   -> invoices  (InvoiceAllocationPort)
invoices -> cycles    (cálculo de ciclo)
invoices <- ledger    (InvoiceTotalsPort, implementada em ledger, ligada no composition root)
customers, cycles: sem dependências de outros módulos
```

## 4. Padrões de comunicação

| Ligação | Padrão | Observação |
|---|---|---|
| Stark para `apps/api` | HTTP POST, assíncrono do ponto de vista do emissor | Responde 200 depois de enfileirar |
| `apps/api` para `apps/consumer` | Fila SQS padrão, com DLQ | Entrega pelo menos uma vez, sem ordem garantida |
| `apps/consumer` para `ledger` | Chamada de função em memória | Uma transação por evento |
| `ledger` para `customers`, `cycles`, `invoices` | Chamada de função por porta, dentro da transação | Sem eventos internos nem mensageria (Q3 = A) |
| `invoices` para `cycles` | Chamada de função direta | Função pura |
| EventBridge Scheduler para `apps/closing-job` | Invocação agendada, mais invocação manual com `referenceDate` | Idempotente |
| `apps/web` para `apps/api` | HTTP JSON com JWT do Cognito | Somente leitura |
| `apps/simulator` para `apps/api` | HTTP POST assinado com chave de teste | Só fora de produção |
| Módulos para Aurora | Drizzle sobre a Data API | `Db` é o cliente ou a transação |

## 5. Fluxos de dados

### 5.1 Ingestão e aplicação de um evento

```mermaid
sequenceDiagram
    participant Stark as Stark
    participant Api as API Lambda
    participant Queue as SQS
    participant Consumer as Consumer Lambda
    participant Apply as ApplyEventService
    participant Db as Aurora

    Stark->>Api: POST webhook com Digital-Signature
    Api->>Api: verifySignature sobre o corpo bruto
    Api->>Queue: corpo bruto
    Api-->>Stark: 200 ou 401
    Queue->>Consumer: lote de mensagens
    Consumer->>Consumer: valida com Zod e ordena por log.created
    Consumer->>Apply: applyEvent
    Apply->>Db: inicia transacao
    Apply->>Db: registra provider e log.id
    Apply->>Db: busca cliente por cardId
    Apply->>Db: aloca fatura e grava lancamentos
    Apply->>Db: confirma transacao
    Apply-->>Consumer: resultado
    Consumer-->>Queue: batchItemFailures
```

Alternativa em texto:

```
1. Stark envia POST /v1/webhooks/stark com Digital-Signature.
2. apps/api verifica a assinatura. Inválida: 401 e fim. Válida: enfileira o corpo bruto e responde 200.
3. apps/consumer recebe o lote, valida cada registro com Zod e ordena por log.created.
4. Para cada evento, ApplyEventService abre uma transação no Aurora:
   registra provider e log.id, busca o cliente por cardId, aloca a fatura, grava os lançamentos
   e resolve pendências. Confirma no fim.
5. O consumidor devolve batchItemFailures. A SQS reentrega as falhas e, esgotadas as tentativas, envia à DLQ.
```

### 5.2 Fechamento

```mermaid
sequenceDiagram
    participant Sched as EventBridge Scheduler
    participant Job as Closing Lambda
    participant Closing as InvoiceClosingService
    participant Db as Aurora

    Sched->>Job: invocacao diaria ou manual com referenceDate
    Job->>Job: valida referenceDate ou usa o dia anterior
    Job->>Closing: closeDueInvoices
    Closing->>Db: lista faturas abertas com fechamento ate a data
    loop cada fatura
        Closing->>Db: bloqueia a fatura e soma os lancamentos
        Closing->>Db: marca como fechada e grava o total
    end
    Closing-->>Job: faturas fechadas e falhas
```

Alternativa em texto:

```
1. O Scheduler (ou o operador, com referenceDate) invoca o job.
2. O handler valida a data. Sem data, usa o dia anterior em America/Sao_Paulo.
3. closeDueInvoices lista as faturas abertas com closingDate <= referenceDate.
4. Para cada fatura, em transação própria: bloqueia, soma os lançamentos, marca como fechada e grava o total.
5. Retorna as faturas fechadas e as falhas. Com falhas, o handler lança erro. A reexecução é segura.
```

### 5.3 Consulta

```
Analista -> apps/web -> API Gateway (JWT authorizer) -> apps/api -> QueryService -> Aurora
```

A API devolve páginas por cursor. O total de fatura aberta é somado na leitura. O total de fatura fechada vem do valor gravado.

## 6. Dados por módulo

| Módulo | Tabelas | Escrevem | Leem |
|---|---|---|---|
| `customers` | `customers`, `cards` | `CustomerRepository` (seed) | `CustomerService`, `CustomerQueryService` |
| `invoices` | `invoices` | `InvoiceAllocator`, `InvoiceClosingService` | `InvoiceQueryService` |
| `ledger` | `ledger_entries` | `ApplyEventService` | `LedgerQueryService`, `LedgerTotalsAdapter` |
| `ledger` (event-inbox) | `processed_events`, `pending_events` | `ApplyEventService` | `PendingEventQueryService` |

Cada tabela é escrita só pelo módulo dono. O `LedgerTotalsAdapter` e os `QueryService` leem tabelas do próprio módulo, e o `InvoiceQueryService` lê só `invoices`.
