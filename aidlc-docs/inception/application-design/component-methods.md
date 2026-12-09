# Métodos dos componentes

Assinaturas em TypeScript, com entradas, saídas e propósito. Os blocos de código são contratos de desenho, não implementação. As regras de negócio detalhadas (casos de borda, arredondamento, tratamento dos itens IA-01, IA-03, IA-04, IA-05 e IA-07) ficam no Functional Design.

Convenções: funções fábrica `createX(deps)`, injeção por parâmetro, dinheiro em `Cents` (inteiro), datas de negócio em `IsoDate` (`YYYY-MM-DD`, fuso `America/Sao_Paulo`), instantes em string ISO 8601.

## 1. `shared`

```ts
type Cents = number;      // inteiro, em centavos
type IsoDate = string;    // 'YYYY-MM-DD' em America/Sao_Paulo

interface PageRequest { cursor?: string; limit?: number }   // limite máximo definido no NFR Design
interface Page<T> { items: T[]; nextCursor: string | null }

encodeCursor(position: Record<string, string | number>): string
decodeCursor(cursor: string): Record<string, string | number>   // lança InvalidCursorError

interface Clock { now(): Date; today(): IsoDate }               // today() em America/Sao_Paulo
interface Logger { info(entry: Record<string, unknown>): void; error(entry: Record<string, unknown>): void }

type Db = /* cliente Drizzle (Data API) ou transação Drizzle, com a mesma interface de consulta */ unknown;

// Erros de domínio. O consumidor trata qualquer erro lançado como falha do item.
class UnknownCardError extends Error {}        // RF-06
class InvalidReversalError extends Error {}    // RF-36
class InvalidEventError extends Error {}
class InvalidCursorError extends Error {}
```

## 2. `customers`

```ts
type DueDay = 5 | 10 | 15 | 20 | 25;

interface Customer { id: string; name: string; dueDay: DueDay }
interface CustomerCard { cardId: string; customerId: string }

interface RegisterCustomerInput {
  name: string;
  dueDay: number;               // validado: só 5, 10, 15, 20 ou 25
  cardIds: readonly string[];
}

interface CustomerService {
  /** Cadastra cliente e cartões (seed). Lança RangeError se dueDay for inválido. */
  registerCustomer(input: RegisterCustomerInput): Promise<Customer>;
  /** Cliente dono do cartão, ou null se não houver. */
  findByCardId(cardId: string): Promise<Customer | null>;
}

interface CustomerRepository {
  insert(customer: Customer, cardIds: readonly string[]): Promise<void>;
  findByCardId(cardId: string): Promise<Customer | null>;
}

interface CustomerQueryService {
  listCustomers(page: PageRequest): Promise<Page<Customer>>;
  getCustomer(customerId: string): Promise<Customer | null>;
}

createCustomerService(deps: { repository: CustomerRepository }): CustomerService
createCustomerQueryService(deps: { db: Db }): CustomerQueryService
```

## 3. `cycles`

```ts
interface CycleConfig { closingOffsetDays: number }     // padrão 7 (RF-31), parâmetro global

interface Cycle {
  dueDate: IsoDate;       // identifica o ciclo para o cliente
  closingDate: IsoDate;   // dueDate menos closingOffsetDays
  startDate: IsoDate;     // dia seguinte ao fechamento anterior
}

interface CycleCalculator {
  /** purchase.created (instante ISO) convertido para a data em America/Sao_Paulo. */
  toCaptureDate(createdAt: string): IsoDate;
  /** Data de fechamento de uma data de vencimento. */
  closingDateFor(dueDate: IsoDate): IsoDate;
  /** Ciclo que contém a data de captura, para o dia de vencimento do cliente (fechamento inclusive). */
  resolveCycle(captureDate: IsoDate, dueDay: DueDay): Cycle;
  /** Ciclo `offset` ciclos depois de `cycle` (offset >= 0). Usado por parcelas e por deslocamento. */
  advanceCycle(cycle: Cycle, offset: number, dueDay: DueDay): Cycle;
}

createCycleCalculator(config: CycleConfig): CycleCalculator
```

Todas as funções são puras. Entradas inválidas lançam `RangeError`.

## 4. `invoices`

```ts
type InvoiceStatus = 'open' | 'closed';

/** Regra de ciclo aplicada ao lançamento (RF-14, RF-62). Valores finais definidos no Functional Design. */
type CycleRule = 'regular' | 'late-arrival-shift' | 'closed-invoice-credit';

interface InvoiceAllocation {
  invoiceId: string;
  dueDate: IsoDate;
  cycleRule: CycleRule;
}

/** Porta consumida pelo ledger. Implementada por InvoiceAllocator. */
interface InvoiceAllocationPort {
  /**
   * Aloca as parcelas de um débito. A posição i do resultado é a fatura da parcela i + 1.
   * Cria a fatura se for o primeiro lançamento do ciclo. Se a fatura do ciclo já estiver
   * fechada, desloca para a próxima fatura aberta (RF-38).
   */
  allocateDebits(input: {
    customerId: string;
    dueDay: DueDay;
    captureDate: IsoDate;
    installmentCount: number;
    referenceDate: IsoDate;     // dia de processamento, em America/Sao_Paulo
  }): Promise<InvoiceAllocation[]>;

  /**
   * Aloca o crédito de uma parcela. Usa a fatura da parcela se estiver aberta.
   * Se estiver fechada, usa a fatura aberta atual (RF-35).
   */
  allocateCredit(input: {
    customerId: string;
    dueDay: DueDay;
    installmentInvoiceId: string;
    referenceDate: IsoDate;
  }): Promise<InvoiceAllocation>;
}

/** Porta declarada por invoices, implementada pelo ledger (LedgerTotalsAdapter). */
interface InvoiceTotalsPort {
  /** Débitos menos créditos por fatura. Faturas sem lançamentos retornam 0. */
  sumByInvoiceIds(invoiceIds: readonly string[]): Promise<Map<string, Cents>>;
}

interface CloseDueInvoicesResult {
  referenceDate: IsoDate;
  closedInvoiceIds: string[];
  failures: { invoiceId: string; errorName: string }[];
}

interface InvoiceClosingService {
  /**
   * Fecha as faturas abertas com closingDate <= referenceDate e grava o total (RF-41).
   * Idempotente: fatura já fechada é ignorada (RF-42). Uma transação por fatura.
   */
  closeDueInvoices(referenceDate: IsoDate): Promise<CloseDueInvoicesResult>;
}

interface InvoiceView {
  id: string;
  customerId: string;
  dueDate: IsoDate;
  closingDate: IsoDate;
  startDate: IsoDate;
  status: InvoiceStatus;
  closedAt: string | null;
  totalCents: Cents;          // aberta: soma na leitura. Fechada: valor gravado (Q5 = A)
}

interface InvoiceQueryService {
  listByCustomer(customerId: string, page: PageRequest): Promise<Page<InvoiceView>>;
  getInvoice(invoiceId: string): Promise<InvoiceView | null>;
}

interface InvoiceRepository {
  findByCustomerAndDueDate(customerId: string, dueDate: IsoDate, lock: boolean): Promise<InvoiceRow | null>;
  insertIfAbsent(row: NewInvoiceRow): Promise<InvoiceRow>;
  findOpenDueUntil(referenceDate: IsoDate, limit: number, afterId?: string): Promise<InvoiceRow[]>;
  markClosed(invoiceId: string, totalCents: Cents, closedAt: Date): Promise<boolean>; // false se já estava fechada
}

createInvoiceAllocator(deps: { repository: InvoiceRepository; cycles: CycleCalculator }): InvoiceAllocationPort
/** Ligado a uma transação por fatura. Montado no composition root. */
interface InvoiceClosingScope { repository: InvoiceRepository; totals: InvoiceTotalsPort }
interface InvoiceClosingUnitOfWork {
  run<T>(work: (scope: InvoiceClosingScope) => Promise<T>): Promise<T>;
}

createInvoiceClosingService(deps: {
  repository: InvoiceRepository;        // leitura da lista de faturas a fechar, fora da transação
  unitOfWork: InvoiceClosingUnitOfWork;
  logger: Logger;
}): InvoiceClosingService
createInvoiceQueryService(deps: { db: Db; totals: InvoiceTotalsPort }): InvoiceQueryService
```

## 5. `ledger`

### 5.1 Evento Stark

```ts
type StarkEvent = z.infer<typeof starkEventSchema>;   // formato em tech-env.md, exemplo 2

starkEventSchema: ZodType<StarkEvent>   // installmentCount padrão 1, mínimo 1; valores negativos aceitos (RF-25)
parseStarkEvent(rawBody: string): StarkEvent          // lança InvalidEventError
```

### 5.2 Lançamento

```ts
type EntryKind = 'debit' | 'credit';
type EntryStatus = 'approved' | 'confirmed' | 'canceled';   // valores finais no Functional Design

interface LedgerEntry {
  id: string;
  provider: 'stark';
  sourceLogId: string;          // log.id
  purchaseId: string;
  endToEndId: string;
  cardId: string;
  cardEnding: string;
  customerId: string;
  invoiceId: string;
  kind: EntryKind;
  amountCents: Cents;
  installmentNumber: number;
  installmentTotal: number;
  captureDate: IsoDate;
  status: EntryStatus;
  cycleRule: CycleRule;
}
// Nenhum campo guarda holderName nem o payload completo (RF-15).

interface LedgerEntryRepository {
  insertMany(entries: readonly LedgerEntry[]): Promise<void>;
  findByPurchaseId(purchaseId: string): Promise<LedgerEntry[]>;     // débitos e créditos da compra
  updateStatusByPurchaseId(purchaseId: string, status: EntryStatus): Promise<number>;
}
```

### 5.3 Funções puras

```ts
/** Divide o total em parcelas. A diferença de centavos vai para a primeira. RangeError se inválido. */
splitInstallments(totalCents: Cents, count: number): Cents[]

/**
 * Distribui um estorno da última parcela para a primeira.
 * `remaining` é o valor ainda abatível de cada parcela. Retorna o crédito por parcela.
 * RangeError se o estorno for negativo ou maior que a soma de `remaining`.
 */
allocateReversal(remaining: readonly Cents[], reversalCents: Cents): Cents[]
```

### 5.4 `event-inbox`

```ts
interface ProcessedEventStore {
  /** Registra provider + logId. Retorna 'duplicate' se já existir (UNIQUE). */
  tryRegister(input: { provider: 'stark'; logId: string; type: string; processedAt: Date }): Promise<'registered' | 'duplicate'>;
}

interface PendingEvent {
  logId: string;
  type: 'reversed' | 'voided' | 'canceled' | 'confirmed';   // canceled e confirmed sujeitos a IA-04
  purchaseId: string;
  endToEndId: string;
  cardId: string;
  cardEnding: string;
  amountCents: Cents;
  eventCreatedAt: string;
}

interface PendingEventStore {
  save(event: PendingEvent): Promise<void>;                           // idempotente por logId
  findByPurchaseId(purchaseId: string): Promise<PendingEvent[]>;      // ordenados por eventCreatedAt
  remove(logId: string): Promise<void>;
}
```

### 5.5 Orquestração de um evento

```ts
type ApplyEventResult =
  | { outcome: 'applied'; entriesCreated: number }
  | { outcome: 'duplicate' }
  | { outcome: 'ignored' }                  // denied e updated
  | { outcome: 'pending' };                 // estorno ou status sem compra

/** Portas consumidas, declaradas no ledger. */
interface CustomerLookupPort { findByCardId(cardId: string): Promise<Customer | null> }
interface CaptureDatePort { toCaptureDate(createdAt: string): IsoDate }

/** Tudo o que um evento usa, ligado à mesma transação. */
interface ApplyEventScope {
  processed: ProcessedEventStore;
  pending: PendingEventStore;
  entries: LedgerEntryRepository;
  customers: CustomerLookupPort;
  cycles: CaptureDatePort;
  invoices: InvoiceAllocationPort;
}

interface ApplyEventUnitOfWork {
  /** Abre uma transação, entrega o escopo ligado a ela, confirma no fim ou desfaz se lançar erro. */
  run<T>(work: (scope: ApplyEventScope) => Promise<T>): Promise<T>;
}

interface ApplyEventService {
  /**
   * Aplica um evento válido em uma transação. Duplicata retorna 'duplicate' (sucesso).
   * Lança UnknownCardError ou InvalidReversalError, que desfazem a transação.
   */
  applyEvent(event: StarkEvent): Promise<ApplyEventResult>;
}

createApplyEventService(deps: {
  unitOfWork: ApplyEventUnitOfWork;
  clock: Clock;
  logger: Logger;
}): ApplyEventService
```

Handlers internos, todos com a forma `(scope: ApplyEventScope, event: StarkEvent, customer: Customer) => Promise<ApplyEventResult>`:

| Handler | `log.type` | Propósito |
|---|---|---|
| `ApprovedHandler` | `approved` | Parcela, aloca, grava débitos e chama `PendingEventResolver` |
| `ReversalHandler` | `reversed`, `voided` | Calcula créditos por parcela, aloca e grava. Sem compra, guarda pendência |
| `StatusChangeHandler` | `canceled`, `confirmed` | Atualiza o status. Sem compra, guarda pendência (IA-04) |
| `IgnoredHandler` | `denied`, `updated` | Sem efeito financeiro. O registro de processado já foi feito (IA-07) |

```ts
interface PendingEventResolver {
  /** Aplica, em ordem de eventCreatedAt, os pendentes da compra que acabou de chegar. */
  resolveForPurchase(scope: ApplyEventScope, purchaseId: string, customer: Customer): Promise<number>;
}
```

### 5.6 Consumidor da SQS

```ts
interface StarkEventConsumerDeps {
  applyEvent: (event: StarkEvent) => Promise<ApplyEventResult>;
  logger: Logger;
}

/** Valida cada registro, ordena os válidos por log.created e aplica em sequência (RF-04, RF-05). */
createStarkEventConsumer(deps: StarkEventConsumerDeps): (event: SQSEvent) => Promise<SQSBatchResponse>
```

Registro inválido ou com erro entra em `batchItemFailures`. O log traz só `messageId` e o nome do erro.

### 5.7 Totais e consultas

```ts
createLedgerTotalsAdapter(deps: { db: Db }): InvoiceTotalsPort

interface LedgerEntryView {
  id: string;
  kind: EntryKind;
  amountCents: Cents;
  installmentNumber: number;
  installmentTotal: number;
  captureDate: IsoDate;
  cardEnding: string;
  status: EntryStatus;
  cycleRule: CycleRule;
}

interface PendingReversalView {
  logId: string;
  purchaseId: string;
  cardEnding: string;
  amountCents: Cents;
  eventCreatedAt: string;
}

interface LedgerQueryService {
  listEntriesByInvoice(invoiceId: string, page: PageRequest): Promise<Page<LedgerEntryView>>;
}

interface PendingEventQueryService {
  listPendingReversals(page: PageRequest): Promise<Page<PendingReversalView>>;
}
```

## 6. Componentes de borda

### 6.1 `apps/api`

```ts
interface StarkWebhookDeps {
  sqs: Pick<SQSClient, 'send'>;
  queueUrl: string;
  verifySignature: (rawBody: string, signature: string) => Promise<boolean>;
}
starkWebhookRoute(deps: StarkWebhookDeps): FastifyPluginAsync     // exemplo 1 de tech-env.md
```

| Rota | Serviço | Resposta |
|---|---|---|
| `POST /v1/webhooks/stark` | n/a | 200 `{ received: true }` ou 401 |
| `GET /v1/customers` | `CustomerQueryService.listCustomers` | `Page<Customer>` |
| `GET /v1/customers/{customerId}` | `CustomerQueryService.getCustomer` | `Customer` ou 404 |
| `GET /v1/customers/{customerId}/invoices` | `InvoiceQueryService.listByCustomer` | `Page<InvoiceView>` |
| `GET /v1/invoices/{invoiceId}` | `InvoiceQueryService.getInvoice` | `InvoiceView` ou 404 |
| `GET /v1/invoices/{invoiceId}/entries` | `LedgerQueryService.listEntriesByInvoice` | `Page<LedgerEntryView>` |
| `GET /v1/pending-reversals` | `PendingEventQueryService.listPendingReversals` | `Page<PendingReversalView>` |

Parâmetros de paginação: `cursor` e `limit`. O JWT é validado no API Gateway. O nome `pending-reversals` pode mudar se o IA-04 incluir `canceled` e `confirmed` na lista.

### 6.2 `apps/closing-job`

```ts
interface ClosingJobEvent { referenceDate?: string }   // 'YYYY-MM-DD'. Ausente: dia anterior em America/Sao_Paulo

createClosingJobHandler(deps: { closing: InvoiceClosingService; clock: Clock; logger: Logger }):
  (event: ClosingJobEvent) => Promise<CloseDueInvoicesResult>
```

- `referenceDate` inválida: lança erro antes de qualquer alteração (US-5.2).
- `referenceDate` ausente (agendamento): usa o dia anterior. O job roda depois da meia-noite, e o dia de fechamento só termina ali (RF-41).
- Se `failures` não estiver vazio, o handler lança erro depois de processar todas as faturas. A reexecução é segura (RF-42).

### 6.3 `apps/simulator` e `packages/simulation`

```ts
type ScenarioName =
  | 'purchase' | 'installment-purchase' | 'reversal' | 'partial-installment-reversal'
  | 'duplicate' | 'out-of-order' | 'invalid-signature';

buildScenario(name: ScenarioName, options: { cardId: string; baseDate: string }): SimulatedRequest[]
signPayload(rawBody: string, privateKeyPem: string): string                 // valor do Digital-Signature
sendSimulated(request: SimulatedRequest, target: { webhookUrl: string; privateKeyPem: string }): Promise<{ status: number }>
```

`POST /v1/simulations/stark` (Lambda `apps/simulator`): recebe `{ scenario, cardId }`, monta os payloads, assina com a chave de teste e envia ao webhook do mesmo ambiente. A chave pública de teste fica no SSM do ambiente que não é de produção.

### 6.4 `apps/cli`

| Comando | Propósito |
|---|---|
| `seed` | Lê um arquivo de clientes e chama `CustomerService.registerCustomer` (RF-70) |
| `simulate <scenario>` | Usa `packages/simulation` contra a URL informada (RF-71) |

### 6.5 `apps/web`

```ts
// Chamadas do apiClient, uma por rota da API de consulta
listCustomers(page: PageRequest): Promise<Page<Customer>>
listInvoices(customerId: string, page: PageRequest): Promise<Page<InvoiceView>>
listEntries(invoiceId: string, page: PageRequest): Promise<Page<LedgerEntryView>>
listPendingReversals(page: PageRequest): Promise<Page<PendingReversalView>>
```

O `apiClient` envia o JWT em cada chamada e converte `application/problem+json` em erro tipado para as telas.
