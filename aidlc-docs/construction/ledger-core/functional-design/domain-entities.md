# Entidades de domínio: U3 `ledger-core`

Base: `construction/plans/ledger-core-functional-design-plan.md` (Q1 a Q20) e `ledger-core-functional-design-clarification-questions.md` (Follow-ups 1 a 5). Regras numeradas em `business-rules.md`. Algoritmos em `business-logic-model.md`.

Os blocos de código são contratos de desenho, não implementação. Onde o contrato muda em relação a `inception/application-design/component-methods.md`, a seção 8 registra o ajuste. Tipos de `shared`, `customers` e `cycles` vêm da U2 (`domain-base/functional-design/domain-entities.md`).

## 1. Evento Stark (`ledger`)

O evento é o envelope do `tech-env.md`. Campos fora da lista abaixo são aceitos na entrada e descartados na leitura (Q2 = A). Nenhum deles é persistido (RF-15).

```ts
interface StarkEvent {
  event: {
    id: string;                          // não vazio
    subscription: 'issuing-purchase';
    log: {
      id: string;                        // log.id, chave de idempotência (RF-10)
      type: LogType;
      created: string;                   // instante ISO 8601 (regra EV-04)
      purchase: {
        id: string;
        endToEndId: string;
        cardId: string;
        cardEnding: string;              // 4 dígitos
        issuerAmount: Cents;             // inteiro, pode ser negativo só em approved (EV-06)
        installmentCount: number;        // inteiro de 1 a 24, padrão 1 (Q1 = A)
        created: string;                 // instante ISO 8601, vira a data de captura
      };
    };
  };
}
type LogType = 'approved' | 'denied' | 'confirmed' | 'reversed' | 'voided' | 'canceled' | 'updated';
starkEventSchema: ZodType<StarkEvent>
parseStarkEvent(rawBody: string): StarkEvent        // InvalidEventError
```

`merchantAmount`, `holderName`, `status`, `errors[]` e `issuingTransactionId` não entram no tipo. O texto original do corpo nunca vai para log nem para tabela.

### Comando interno

Os handlers recebem um comando achatado. O mesmo comando serve para o evento que acabou de chegar e para o pendente guardado (regra PD-05).

```ts
interface EventCommand {
  logId: string;
  type: Exclude<LogType, 'denied' | 'updated'>;
  logCreatedAt: string;          // log.created
  eventDate: IsoDate;            // data de log.created em America/Sao_Paulo (CY-04)
  purchaseId: string;
  endToEndId: string;
  cardId: string;
  cardEnding: string;
  amountCents: Cents;            // issuerAmount do evento
  installmentCount: number;
  purchaseCreatedAt: string;     // purchase.created
}
```

## 2. Lançamento (`ledger`)

```ts
type EntryKind = 'debit' | 'credit';
/** Origem do lançamento. 'approved' nasce de um approved. 'reversal' nasce de reversed ou voided. */
type EntryOrigin = 'approved' | 'reversal';
/** Valores finais (Q11 = B). Ver regras ST-01 a ST-06. */
type EntryStatus = 'approved' | 'confirmed' | 'canceled';

interface LedgerEntry {
  id: string;                    // UUID v7
  provider: 'stark';
  sourceLogId: string;           // log.id do evento que criou o lançamento
  purchaseId: string;
  endToEndId: string;
  cardId: string;
  cardEnding: string;
  customerId: string;
  invoiceId: string;
  kind: EntryKind;
  origin: EntryOrigin;
  amountCents: Cents;            // sempre maior ou igual a 0. O sinal está em kind
  installmentNumber: number;     // de 1 a installmentTotal
  installmentTotal: number;      // de 1 a 24
  captureDate: IsoDate;          // data de captura original, mesmo no crédito (RF-35)
  status: EntryStatus;
  cycleRule: CycleRule;          // 'regular' | 'late-arrival-shift' | 'closed-invoice-credit' (Q17 = A)
}
```

Combinações válidas de `kind` e `origin`:

| `origin` | `kind` | Quando |
|---|---|---|
| `approved` | `debit` | `approved` com `issuerAmount` maior ou igual a 0. Uma por parcela |
| `approved` | `credit` | `approved` com `issuerAmount` negativo (crédito do lojista, Q8 = A). Sempre 1 de 1 |
| `reversal` | `credit` | `reversed` ou `voided`. Uma por parcela abatida. Mesmo `installmentNumber` e `installmentTotal` da parcela |

Nenhum campo guarda `holderName`, `merchantAmount` ou o payload (RF-15).

```ts
interface LedgerEntryRepository {
  insertMany(entries: readonly LedgerEntry[]): Promise<void>;
  /** Todos os lançamentos da compra, ordenados por installmentNumber e id. */
  findByPurchaseId(purchaseId: string): Promise<LedgerEntry[]>;
  /** Muda o status só dos lançamentos de origin 'approved' (confirmed) ou de todos (canceled). Devolve quantos mudaram. */
  updateStatus(purchaseId: string, target: 'confirmed' | 'canceled'): Promise<number>;
}
```

## 3. Processados e pendentes (`ledger`)

```ts
type ProcessedOutcome = 'applied' | 'ignored' | 'pending';
interface ProcessedEventStore {
  /** Insere provider + logId. 'duplicate' se já existe (UNIQUE). O outcome inicial é 'applied'. */
  tryRegister(input: { provider: 'stark'; logId: string; type: LogType; purchaseId: string; processedAt: Date }): Promise<'registered' | 'duplicate'>;
  /** Corrige o outcome ao fim do processamento, na mesma transação. */
  setOutcome(logId: string, outcome: ProcessedOutcome): Promise<void>;
}

type PendingType = 'reversed' | 'voided' | 'canceled' | 'confirmed';
type PendingState = 'pending' | 'applied' | 'ignored' | 'rejected';
type PendingRejection = 'reversal-exceeds-remaining' | 'card-mismatch' | 'merchant-credit-not-reversible';
interface PendingEvent {
  logId: string;
  type: PendingType;
  purchaseId: string;
  endToEndId: string;
  cardId: string;
  cardEnding: string;
  customerId: string;            // exigido (Q20 = B): cartão sem cliente vai para a DLQ
  amountCents: Cents;            // issuerAmount do evento. Em voided é só informação (Follow-up 4 = A)
  eventCreatedAt: string;        // log.created
  state: PendingState;
  rejection: PendingRejection | null;
}
interface PendingEventStore {
  save(event: PendingEvent): Promise<void>;                              // idempotente por logId
  /** Só state = 'pending', ordenados por eventCreatedAt e logId. */
  findPendingByPurchaseId(purchaseId: string): Promise<PendingEvent[]>;
  resolve(logId: string, state: 'applied' | 'ignored' | 'rejected', rejection: PendingRejection | null, resolvedAt: Date): Promise<void>;
}
```

`processed_events.outcome` guarda o resultado da primeira entrega. Um pendente que depois é aplicado continua `pending` ali. O estado final está em `pending_events.state`.

## 4. `invoices`

```ts
type InvoiceStatus = 'open' | 'closed';
interface Invoice {
  id: string;                    // UUID v7
  customerId: string;
  dueDate: IsoDate;
  closingDate: IsoDate;
  startDate: IsoDate;
  status: InvoiceStatus;
  closedAt: Date | null;
  closedTotalCents: Cents | null; // gravado no fechamento (U5). Pode ser negativo (Q18 = A)
}
interface InvoiceAllocation { invoiceId: string; dueDate: IsoDate; cycleRule: CycleRule }

interface InvoiceAllocationPort {
  /** Aloca as parcelas. A posição i é a fatura da parcela i + 1. Cada parcela é alocada sozinha (Q16 = A). */
  allocateInstallments(input: { customerId: string; dueDay: DueDay; captureDate: IsoDate; installmentCount: number }): Promise<InvoiceAllocation[]>;
  /** Aloca o crédito de uma parcela abatida (Q15 = C). */
  allocateCredit(input: { customerId: string; dueDay: DueDay; installmentInvoiceId: string; eventDate: IsoDate }): Promise<InvoiceAllocation>;
}
interface InvoiceRepository {
  findById(invoiceId: string, lock: boolean): Promise<Invoice | null>;
  findByCustomerAndDueDate(customerId: string, dueDate: IsoDate, lock: boolean): Promise<Invoice | null>;
  /** Fatura do cliente com startDate <= date <= closingDate, ou null. */
  findCovering(customerId: string, date: IsoDate, lock: boolean): Promise<Invoice | null>;
  /** Fatura aberta de menor dueDate do cliente, ou null. */
  findOldestOpen(customerId: string, lock: boolean): Promise<Invoice | null>;
  /** Maior closingDate entre as faturas do cliente com dueDate menor que o informado, ou null. */
  findLastClosingBefore(customerId: string, dueDate: IsoDate): Promise<IsoDate | null>;
  insertIfAbsent(invoice: NewInvoice): Promise<Invoice>;      // ON CONFLICT (customer_id, due_date) DO NOTHING e releitura
  hasAnyForCustomer(customerId: string): Promise<boolean>;
}
// U5 acrescenta findOpenDueUntil e markClosed (condicionado a status = open).

/** Declarada em invoices, implementada por ledger (LedgerTotalsAdapter). */
interface InvoiceTotalsPort {
  /** Regra TT-01 por fatura. Fatura sem lançamento devolve 0. */
  sumByInvoiceIds(invoiceIds: readonly string[]): Promise<Map<string, Cents>>;
}
```

`InvoiceRepository.hasAnyForCustomer` implementa `CustomerInvoicesPort.hasInvoices` da U2 (regra AL-12).

## 5. Visões de consulta

```ts
interface InvoiceView {
  id: string;
  customerId: string;
  dueDate: IsoDate;
  closingDate: IsoDate;
  startDate: IsoDate;
  status: InvoiceStatus;
  closedAt: string | null;
  totalCents: Cents;             // aberta: soma na leitura (TT-01). Fechada: closedTotalCents
}
interface LedgerEntryView {
  id: string;
  purchaseId: string;
  kind: EntryKind;
  amountCents: Cents;
  installmentNumber: number;
  installmentTotal: number;
  captureDate: IsoDate;
  cardEnding: string;
  status: EntryStatus;
  cycleRule: CycleRule;          // o rótulo em português vem de CYCLE_RULE_LABELS (U2)
}
interface PendingEventView {
  logId: string;
  type: PendingType;
  purchaseId: string;
  cardEnding: string;
  amountCents: Cents;
  eventCreatedAt: string;
  customerId: string;
}
interface InvoiceQueryService {
  listByCustomer(customerId: string, page: PageRequest): Promise<Page<InvoiceView>>;   // QR-01
  getInvoice(invoiceId: string): Promise<InvoiceView | null>;
}
interface LedgerQueryService {
  listEntriesByInvoice(invoiceId: string, page: PageRequest): Promise<Page<LedgerEntryView>>;   // QR-02
}
interface PendingEventQueryService {
  listPendingEvents(page: PageRequest, filter?: { types?: readonly PendingType[] }): Promise<Page<PendingEventView>>;   // QR-03
}
```

Cursores (`CursorKind` da U2): `invoices` com `{ dueDate }`, `entries` com `{ captureDate, purchaseId, installmentNumber, id }` e `pending-events` com `{ eventCreatedAt, logId }`.

## 6. Orquestração

```ts
type ApplyEventResult =
  | { outcome: 'applied'; entriesCreated: number }
  | { outcome: 'duplicate' }
  | { outcome: 'ignored' }
  | { outcome: 'pending' };
interface ApplyEventScope {
  processed: ProcessedEventStore;
  pending: PendingEventStore;
  entries: LedgerEntryRepository;
  customers: CustomerLookupPort;
  cycles: CaptureDatePort;
  invoices: InvoiceAllocationPort;
  ids: IdGenerator;
}
```

Os handlers, o `PendingEventResolver`, a unidade de trabalho e `createApplyEventService` seguem `component-methods.md`, com os ajustes da seção 8.

## 7. Tabelas (migrations da U3)

`invoices`

| Coluna | Tipo | Restrição | Regra |
|---|---|---|---|
| `id` | `uuid` | PK | AL-01 |
| `customer_id` | `uuid` | `NOT NULL`, FK para `customers.id` | |
| `due_date` | `date` | `NOT NULL` | |
| `closing_date` | `date` | `NOT NULL` | |
| `start_date` | `date` | `NOT NULL`, `CHECK (start_date <= closing_date AND closing_date < due_date)` | AL-03 |
| `status` | `text` | `NOT NULL`, `CHECK (status IN ('open', 'closed'))` | |
| `closed_at` | `timestamptz` | `NULL` | |
| `closed_total_cents` | `bigint` | `NULL` | TT-02 |
| `created_at` | `timestamptz` | `NOT NULL` | |

Restrições: `UNIQUE (customer_id, due_date)` e `CHECK ((status = 'open' AND closed_at IS NULL AND closed_total_cents IS NULL) OR (status = 'closed' AND closed_at IS NOT NULL AND closed_total_cents IS NOT NULL))`. Índices: `(customer_id, start_date, closing_date)` para `findCovering`, e parcial `(customer_id, due_date) WHERE status = 'open'` para `findOldestOpen`. A U5 acrescenta, se precisar, um índice parcial por `closing_date`.

`ledger_entries`

| Coluna | Tipo | Restrição | Regra |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `provider` | `text` | `NOT NULL`, `CHECK (provider = 'stark')` | RF-10 |
| `source_log_id` | `text` | `NOT NULL` | |
| `purchase_id` | `text` | `NOT NULL` | |
| `end_to_end_id` | `text` | `NOT NULL` (sem `UNIQUE`, RF-12) | |
| `card_id` | `text` | `NOT NULL` | |
| `card_ending` | `text` | `NOT NULL`, `CHECK (card_ending ~ '^[0-9]{4}$')` | EV-03 |
| `customer_id` | `uuid` | `NOT NULL`, FK para `customers.id` | |
| `invoice_id` | `uuid` | `NOT NULL`, FK para `invoices.id` | |
| `kind` | `text` | `NOT NULL`, `CHECK (kind IN ('debit', 'credit'))` | |
| `origin` | `text` | `NOT NULL`, `CHECK (origin IN ('approved', 'reversal'))` | |
| `amount_cents` | `bigint` | `NOT NULL`, `CHECK (amount_cents >= 0)` | RF-13 |
| `installment_number` | `smallint` | `NOT NULL` | |
| `installment_total` | `smallint` | `NOT NULL`, `CHECK (installment_total BETWEEN 1 AND 24 AND installment_number BETWEEN 1 AND installment_total)` | EV-05 |
| `capture_date` | `date` | `NOT NULL` | |
| `status` | `text` | `NOT NULL`, `CHECK (status IN ('approved', 'confirmed', 'canceled'))` | ST-01 |
| `cycle_rule` | `text` | `NOT NULL`, `CHECK (cycle_rule IN ('regular', 'late-arrival-shift', 'closed-invoice-credit'))` | CY-09 |
| `created_at` | `timestamptz` | `NOT NULL` | |

Restrições: `UNIQUE (provider, source_log_id, installment_number)` e `UNIQUE (purchase_id, installment_number) WHERE origin = 'approved'` (garante um único `approved` por compra, AP-02). `CHECK (origin = 'approved' OR kind = 'credit')`. Índices: `(invoice_id, capture_date, purchase_id, installment_number, id)` para a consulta paginada e `(purchase_id)`.

`processed_events`

| Coluna | Tipo | Restrição | Regra |
|---|---|---|---|
| `provider` | `text` | PK parcial, `CHECK (provider = 'stark')` | ID-01 |
| `log_id` | `text` | PK parcial. `PRIMARY KEY (provider, log_id)` | ID-01 |
| `log_type` | `text` | `NOT NULL` | |
| `purchase_id` | `text` | `NOT NULL` | |
| `outcome` | `text` | `NOT NULL`, `CHECK (outcome IN ('applied', 'ignored', 'pending'))` | ID-05 |
| `processed_at` | `timestamptz` | `NOT NULL` | |

`pending_events`

| Coluna | Tipo | Restrição | Regra |
|---|---|---|---|
| `provider` | `text` | PK parcial | |
| `log_id` | `text` | PK parcial. `PRIMARY KEY (provider, log_id)` | PD-01 |
| `log_type` | `text` | `NOT NULL`, `CHECK (log_type IN ('reversed', 'voided', 'canceled', 'confirmed'))` | |
| `purchase_id` | `text` | `NOT NULL` | |
| `end_to_end_id` | `text` | `NOT NULL` | |
| `card_id` | `text` | `NOT NULL` | |
| `card_ending` | `text` | `NOT NULL` | |
| `customer_id` | `uuid` | `NOT NULL`, FK para `customers.id` | PD-02 |
| `amount_cents` | `bigint` | `NOT NULL` | |
| `event_created_at` | `timestamptz` | `NOT NULL` | |
| `state` | `text` | `NOT NULL`, `CHECK (state IN ('pending', 'applied', 'ignored', 'rejected'))` | PD-06 |
| `rejection_reason` | `text` | `NULL`, só quando `state = 'rejected'` | PD-07 |
| `created_at` | `timestamptz` | `NOT NULL` | |
| `resolved_at` | `timestamptz` | `NULL` | |

Índices parciais `WHERE state = 'pending'`: `(event_created_at, log_id)` para a lista e `(purchase_id)` para a resolução. Sem coluna de prazo (RF-26). Nenhuma tabela tem `holder_name` nem payload (RF-15).

### Relações

```mermaid
erDiagram
    CUSTOMERS ||--o{ INVOICES : "tem"
    CUSTOMERS ||--o{ LEDGER_ENTRIES : "possui"
    CUSTOMERS ||--o{ PENDING_EVENTS : "origina"
    INVOICES ||--o{ LEDGER_ENTRIES : "contem"
    PROCESSED_EVENTS {
        text provider PK
        text log_id PK
        text log_type
        text purchase_id
        text outcome
        timestamptz processed_at
    }
    INVOICES {
        uuid id PK
        uuid customer_id FK
        date due_date UK
        date closing_date
        date start_date
        text status
        bigint closed_total_cents
    }
    LEDGER_ENTRIES {
        uuid id PK
        text source_log_id
        text purchase_id
        uuid invoice_id FK
        text kind
        text origin
        bigint amount_cents
        smallint installment_number
        text status
        text cycle_rule
    }
    PENDING_EVENTS {
        text provider PK
        text log_id PK
        text log_type
        text purchase_id
        uuid customer_id FK
        text state
    }
```

Texto alternativo: um cliente (`customers`) tem várias faturas (`invoices`), vários lançamentos (`ledger_entries`) e vários eventos pendentes (`pending_events`). Cada fatura contém vários lançamentos, e cada lançamento pertence a uma fatura. `processed_events` não tem chave estrangeira: ela liga o `log.id` ao resultado do processamento. A compra (`purchase_id`) liga lançamentos, pendentes e processados por valor, sem tabela própria.

## 8. Ajustes em relação a `component-methods.md` e à U2

| # | Antes | Agora | Motivo |
|---|---|---|---|
| 1 | `EntryStatus = 'approved' \| 'confirmed' \| 'canceled'` | Igual, com transições em ST-01 a ST-06 | Q11 = B |
| 2 | `LedgerEntry` sem `origin` | Novo campo `origin` | Q8 = A, Follow-up 2 e 3: separa o crédito do lojista do crédito de estorno |
| 3 | `PendingEvent` sem cliente e sem estado, com `remove(logId)` | `customerId`, `state`, `rejection`. Troca `remove` por `resolve` | Q9 = A (rejeitado fica registrado), Q20 = B |
| 4 | `PendingEventQueryService.listPendingReversals` e `PendingReversalView` | `listPendingEvents(page, filter)` e `PendingEventView`, com `type` e `customerId` | Q12 = B, Q20 = B, Follow-up 5 = A. Rota `GET /v1/pending-events` com `type` opcional (lista separada por vírgula). Muda o contrato da U6 e da U7 |
| 5 | `ProcessedEventStore.tryRegister` com `type` e sem outcome | Mais `purchaseId` e `setOutcome` | Q14 = A. O outcome só se conhece no fim |
| 6 | `InvoiceAllocationPort.allocateDebits` com `referenceDate` | `allocateInstallments` sem data de processamento. `allocateCredit` recebe `eventDate` (data de `log.created`) | Q15 = C: a alocação não depende do relógio (NP-02) |
| 7 | `InvoiceRepository` com `insertIfAbsent`, `findByCustomerAndDueDate`, `findOpenDueUntil`, `markClosed` | Mais `findById`, `findCovering`, `findOldestOpen`, `findLastClosingBefore`, `hasAnyForCustomer`. `findOpenDueUntil` e `markClosed` ficam para a U5 | CY-08, Q15 = C, `CustomerInvoicesPort` |
| 8 | `starkEventSchema` com `purchase.passthrough()` | Campos obrigatórios fixos, extras descartados, regras cruzadas por `log.type` | Q1 = A, Q2 = A, Q8 = A |
| 9 | `ApplyEventScope` sem `ids` | Mais `ids: IdGenerator` | O escopo gera os ids dos lançamentos |
| 10 | `CustomerLookupPort` e `UnknownCardError` só para eventos com efeito | A busca do cliente vale para todo `log.type` | Q13 = B (IA-07) |
| 12 | `InvalidReversalError` sem campos extras (U2, `shared/errors`) | Campo `reason: 'reversal-exceeds-remaining' \| 'merchant-credit-not-reversible'` | PD-07 precisa do motivo para marcar o pendente como `rejected`. O campo não carrega valor de entrada |
| 11 | `createInvoiceQueryService(deps: { db })` | Recebe um `InvoiceReadRepository`, como a U2 fez com `CustomerReadRepository` | Consultas testáveis em memória (a confirmar no Code Generation) |
