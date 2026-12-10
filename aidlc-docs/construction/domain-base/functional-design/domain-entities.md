# Entidades de domínio: U2 `domain-base`

Base: `construction/plans/domain-base-functional-design-plan.md` (Q1 a Q11) e `domain-base-functional-design-clarification-questions.md` (Follow-ups 1 a 4). Regras numeradas em `business-rules.md`. Algoritmos em `business-logic-model.md`.

Os blocos de código são contratos de desenho, não implementação. Onde o contrato muda em relação a `inception/application-design/component-methods.md`, a seção 7 registra o ajuste.

## 1. `shared`: tipos de valor

Representação por apelido simples, com funções de validação usadas nas fronteiras (Q11 = B).

```ts
type Cents = number;     // inteiro seguro, pode ser negativo (RF-25). Regra SH-01
type IsoDate = string;   // 'YYYY-MM-DD', data civil em America/Sao_Paulo. Regra SH-02

isCents(value: unknown): value is Cents
assertCents(value: unknown, field: string): Cents        // RangeError
isIsoDate(value: unknown): value is IsoDate
assertIsoDate(value: unknown, field: string): IsoDate    // RangeError
```

A mensagem do `RangeError` traz o nome do campo e a regra, nunca o valor recebido (o valor pode vir de um payload com dados pessoais).

## 2. `shared`: paginação e cursor

```ts
interface PageRequest { cursor?: string; limit: number }   // limit já validado pela U6 (premissa 4)
interface Page<T> { items: T[]; nextCursor: string | null }

type CursorPosition = Record<string, string | number>;
type CursorKind = 'customers' | (string & {});   // a U3 acrescenta 'invoices', 'entries', 'pending-reversals'

encodeCursor(kind: CursorKind, position: CursorPosition): string
decodeCursor(kind: CursorKind, cursor: string): CursorPosition   // InvalidCursorError
```

Forma interna do cursor (Q9 = A): base64url, sem preenchimento, de `{"k": kind, "p": position}`. Sem assinatura.

## 3. `shared`: serviços técnicos

```ts
interface Clock {
  now(): Date;
  today(): IsoDate;            // data civil de now() em America/Sao_Paulo
}

interface IdGenerator {
  newId(): string;             // UUID v7 (Q8 = C: a ordem do id segue a ordem de criação)
}

interface Logger {
  info(entry: LogEntry): void;
  error(entry: LogEntry): void;
}
type LogValue = string | number | boolean | null | LogValue[] | { [key: string]: LogValue };
type LogEntry = Record<string, LogValue>;

createLogger(deps?: { write?: (line: string) => void; clock?: Clock }): Logger
LOG_ALLOWED_KEYS: ReadonlySet<string>      // lista de permissão (Q10 = B). Regra SH-07
```

## 4. `shared`: erros de domínio

| Erro | Quem lança | Campos além de `name` e `message` |
|---|---|---|
| `RangeError` (nativo) | Validação de entrada em todos os módulos (RNF-TST-07) | Nenhum |
| `InvalidCursorError` | `decodeCursor` e os `QueryService` | Nenhum |
| `CustomerConflictError` | `CustomerService.registerCustomer` | `reason: 'card-owned-by-other-customer' \| 'due-day-change-with-invoices'` |
| `UnknownCardError` | U3 (`ApplyEventService`, RF-06) | Nenhum |
| `InvalidReversalError` | U3 (RF-36) | Nenhum |
| `InvalidEventError` | U3 (`parseStarkEvent`) | Nenhum |

A U2 declara as seis classes de domínio em `shared/errors`. Todas têm `name` igual ao nome da classe, para o log do consumidor gravar só `errorName`. Nenhuma mensagem traz valores de entrada.

## 5. `customers`

```ts
type DueDay = 5 | 10 | 15 | 20 | 25;
const DUE_DAYS: readonly DueDay[] = [5, 10, 15, 20, 25];
isDueDay(value: unknown): value is DueDay

interface Customer {
  id: string;          // UUID v7
  name: string;        // nome da primeira entrada, sem espaços nas pontas (Follow-up 2 = B)
  dueDay: DueDay;
}

interface CustomerCard { cardId: string; customerId: string }

interface RegisterCustomerInput {
  name: string;
  dueDay: number;                 // validado: CU-03
  cardIds: readonly string[];     // validado: CU-04
}

type RegisterCustomerOutcome = 'created' | 'updated' | 'unchanged';
interface RegisterCustomerResult { customer: Customer; outcome: RegisterCustomerOutcome }

interface CustomerService {
  /** Upsert pelo nome normalizado (CU-05 a CU-09). RangeError ou CustomerConflictError. */
  registerCustomer(input: RegisterCustomerInput): Promise<RegisterCustomerResult>;
  /** Cliente dono do cartão, ou null. */
  findByCardId(cardId: string): Promise<Customer | null>;
}
```

### Portas e repositório

```ts
/** Declarada em customers/ports.ts. Implementada pelo módulo invoices (U3), ligada no composition root. */
interface CustomerInvoicesPort {
  hasInvoices(customerId: string): Promise<boolean>;
}

interface CustomerRepository {
  findByNameKey(nameKey: string, lock: boolean): Promise<Customer | null>;
  findCardOwners(cardIds: readonly string[]): Promise<CustomerCard[]>;
  findByCardId(cardId: string): Promise<Customer | null>;
  insert(customer: Customer, nameKey: string, createdAt: Date): Promise<void>;
  updateDueDay(customerId: string, dueDay: DueDay, updatedAt: Date): Promise<void>;
  addCards(customerId: string, cardIds: readonly string[], createdAt: Date): Promise<void>;
}

/** Escopo ligado a uma transação, como o ApplyEventUnitOfWork da U3. */
interface CustomerRegistrationScope { repository: CustomerRepository; invoices: CustomerInvoicesPort }
interface CustomerRegistrationUnitOfWork {
  run<T>(work: (scope: CustomerRegistrationScope) => Promise<T>): Promise<T>;
}

createCustomerService(deps: {
  unitOfWork: CustomerRegistrationUnitOfWork;
  repository: CustomerRepository;          // leitura fora de transação (findByCardId)
  ids: IdGenerator;
  clock: Clock;
}): CustomerService

interface CustomerQueryService {
  listCustomers(page: PageRequest): Promise<Page<Customer>>;   // ordem por id (Q8 = C)
  getCustomer(customerId: string): Promise<Customer | null>;
}
createCustomerQueryService(deps: { db: Db }): CustomerQueryService
```

### Tabelas (migrations da U2)

`customers`

| Coluna | Tipo | Restrição | Regra |
|---|---|---|---|
| `id` | `uuid` | PK | CU-10 |
| `name` | `text` | `NOT NULL`, `char_length` de 1 a 120 | CU-02 |
| `name_key` | `text` | `NOT NULL`, `UNIQUE` | CU-01 |
| `due_day` | `smallint` | `NOT NULL`, `CHECK (due_day IN (5, 10, 15, 20, 25))` | CU-03 |
| `created_at` | `timestamptz` | `NOT NULL` | |
| `updated_at` | `timestamptz` | `NOT NULL` | Muda quando o vencimento muda |

`cards`

| Coluna | Tipo | Restrição | Regra |
|---|---|---|---|
| `card_id` | `text` | PK (cada cartão tem um dono) | CU-07 |
| `customer_id` | `uuid` | `NOT NULL`, FK para `customers.id` | |
| `created_at` | `timestamptz` | `NOT NULL` | |

Índice em `cards.customer_id`. Nenhuma coluna guarda `cardEnding`, `holderName` ou dados de documento (RF-15). O `cardEnding` vem do evento e fica no lançamento (U3).

### Relações

```mermaid
erDiagram
    CUSTOMERS ||--o{ CARDS : "possui"
    CUSTOMERS {
        uuid id PK
        text name
        text name_key UK
        smallint due_day
        timestamptz created_at
        timestamptz updated_at
    }
    CARDS {
        text card_id PK
        uuid customer_id FK
        timestamptz created_at
    }
```

Texto alternativo: um cliente (`customers`) tem zero ou mais cartões (`cards`). Cada cartão pertence a exatamente um cliente, por `cards.customer_id`. A U3 liga `invoices.customer_id` e `ledger_entries.customer_id` a `customers.id`.

## 6. `cycles`

```ts
interface CycleConfig { closingOffsetDays: number }   // inteiro de 1 a 20 (Q1 = A), padrão 7. Regra CY-01

interface Cycle {
  dueDate: IsoDate;       // dia = dueDay do cliente
  closingDate: IsoDate;   // dueDate - closingOffsetDays
  startDate: IsoDate;     // fechamento do ciclo anterior + 1 dia
}

interface CycleCalculator {
  readonly config: CycleConfig;
  toCaptureDate(createdAt: string): IsoDate;                        // CY-04, CY-05
  closingDateFor(dueDate: IsoDate): IsoDate;                        // CY-02
  resolveCycle(captureDate: IsoDate, dueDay: DueDay): Cycle;         // CY-06
  advanceCycle(cycle: Cycle, offset: number, dueDay: DueDay): Cycle; // CY-07
}
createCycleCalculator(config: CycleConfig): CycleCalculator          // RangeError se CY-01 falhar

/** Regra de ciclo gravada em cada lançamento (RF-14, RF-62). Q4 = A. */
type CycleRule = 'regular' | 'late-arrival-shift' | 'closed-invoice-credit';
const CYCLE_RULE_LABELS: Record<CycleRule, string>;   // rótulos da tela, regra CY-09
```

`DueDay` é importado de `customers` como tipo de valor (regra de dependência de `components.md`: tipos de valor podem ser importados do módulo dono).

## 7. Ajustes em relação a `component-methods.md`

| # | Antes | Agora | Motivo |
|---|---|---|---|
| 1 | `encodeCursor(position)` e `decodeCursor(cursor)` | Recebem também `kind` | Q9 = A: cursor de outra lista é recusado |
| 2 | `registerCustomer` devolve `Customer` | Devolve `{ customer, outcome }` | Upsert (Follow-up 1). A seed registra o que fez |
| 3 | `createCustomerService({ repository })` | Recebe `unitOfWork`, `repository`, `ids` e `clock` | O upsert lê e grava em uma transação e consulta `CustomerInvoicesPort` (Follow-up 3 = B) |
| 4 | `CustomerRepository` com `insert` e `findByCardId` | Mais `findByNameKey`, `findCardOwners`, `updateDueDay` e `addCards` | Upsert |
| 5 | Nova porta `CustomerInvoicesPort` em `customers` | Implementada por `invoices` na U3 | Follow-up 3 = B. Mantém a regra de não importar outro módulo |
| 6 | `CycleRule` declarado em `invoices` | Declarado em `cycles`, com rótulos | O backlog deixou os valores finais para a U2. `invoices` e `ledger` importam como tipo de valor |
| 7 | Sem `IdGenerator` | `IdGenerator` em `shared` | UUID v7 gerado na aplicação (Q8 = C), e os testes injetam ids previsíveis |
| 8 | Sem `CustomerConflictError` | Novo erro em `shared/errors` | Conflitos do upsert (CU-07 e CU-08) |
| 9 | `Logger` com `Record<string, unknown>` | `LogEntry` com valores serializáveis e lista de permissão | Q10 = B |
| 10 | `createCustomerQueryService(deps: { db: Db })` | `createCustomerQueryService(deps: { reader: CustomerReadRepository })`, com `listAfterId` e `findById` | Code Generation da U2, premissa 4: a paginação é testada em memória (P-17) |
| 11 | `Logger` com `info` e `error` | Mais `child(context)` | NFR Design da U2, P10 |
