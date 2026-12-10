# Componentes lógicos: U2 `domain-base`

Base: `nfr-design-patterns.md` (P9 a P16), `functional-design/` e `construction/foundation/nfr-design/logical-components.md` (LC-01 a LC-15). A numeração continua a da U1. O LC-09 (`Logger`) foi previsto pela U1 e é implementado aqui.

Caminhos relativos a `packages/domain/`, salvo quando indicado. Os nomes de arquivo são previsão. A Code Generation os fixa.

## 1. Componentes

### `shared`

| ID | Componente | Local | Responsabilidade | Padrão ou regra |
|---|---|---|---|---|
| LC-09 | `Logger` | `src/shared/logging/` | `createLogger`, `LOG_ALLOWED_KEYS`, filtro da lista de permissão, `redact` e destino síncrono do `pino`, `withInvocationContext` | P9, P10, SH-07 a SH-09 |
| LC-16 | Tipos de valor | `src/shared/values/` | `Cents`, `IsoDate`, `isCents`, `assertCents`, `isIsoDate`, `assertIsoDate`, `toSaoPauloDate(instant)` (função pura, usada por `cycles` e pelo `Clock`) | SH-01, SH-02, CY-04, P16 |
| LC-17 | Paginação e cursor | `src/shared/pagination/` | `PageRequest`, `Page`, `assertPageRequest`, `encodeCursor`, `decodeCursor` | SH-03 a SH-06 |
| LC-18 | Relógio | `src/shared/time/` | `Clock`, `createSystemClock`. `today()` usa `toSaoPauloDate` (LC-16) | SH-10 |
| LC-19 | Gerador de ids | `src/shared/ids/` | `IdGenerator`, `createUuidV7Generator` (pacote `uuid`) | SH-11 |
| LC-20 | Erros de domínio | `src/shared/errors/` (já tem `ConfigError`) | `InvalidCursorError`, `CustomerConflictError`, `UnknownCardError`, `InvalidReversalError`, `InvalidEventError` | SH-12, `domain-entities.md` seção 4 |
| LC-21 | Esquema das tabelas `customers` e `cards` | `src/shared/db/schema/customers.ts`, exportado por `schema/index.ts` | Tabelas do Drizzle com as restrições de NFR-DMB-04. Fica em `shared/db` porque o `Schema` da U1 é montado ali e o `shared` não importa módulos (P15) | NFR-DMB-04 |
| LC-22 | Migration da U2 | `drizzle/` (primeira migration, gerada pelo `drizzle-kit`) | Cria `customers` e `cards` | P5 da U1 |
| LC-23 | Dublês e geradores | `src/shared/testing/` (`index.ts` exportado por `@engine/domain/testing`) | Geradores (PBT-07) e dublês: `createInMemoryCustomerStore`, `createFixedClock`, `createSequentialIdGenerator`, `createMemoryLogWriter` | P14 |

### `customers`

| ID | Componente | Local | Responsabilidade | Padrão ou regra |
|---|---|---|---|---|
| LC-24 | Módulo `customers` | `src/customers/` | `DueDay` e `isDueDay`, `registerCustomerInputSchema` e `parseRegisterCustomerInput`, `normalizeNameKey`, `ports.ts` (`CustomerInvoicesPort`), `createCustomerService`, `createCustomerQueryService` | CU-01 a CU-15, P16 |
| LC-25 | Persistência de `customers` | `src/customers/drizzle/` | `createDrizzleCustomerRepository(db)`, `createDrizzleCustomerUnitOfWork(db, invoicesFactory)` com `db.transaction` e `FOR UPDATE` | P12 |

### `cycles`

| ID | Componente | Local | Responsabilidade | Padrão ou regra |
|---|---|---|---|---|
| LC-26 | Módulo `cycles` | `src/cycles/` | `CycleConfig`, `loadCycleConfig(env)`, `createCycleCalculator`, `Cycle`, `CycleRule`, `CYCLE_RULE_LABELS` | CY-01 a CY-10, P11 |

### Qualidade

| ID | Componente | Local | Responsabilidade | Padrão ou regra |
|---|---|---|---|---|
| LC-27 | Cobertura por pasta | `vitest.config.ts` do pacote (e, se preciso, `definePackageConfig` em `vitest.shared.ts` na raiz) | 100% de linhas e de ramos em `src/cycles/**`. 80% de linhas no restante | NFR-DMB-15 |
| LC-28 | Regras de fronteira | `eslint.config.js` (raiz, extensão do LC-13) | Regras de P15 | P15 |
| LC-30 | Contrato do parâmetro `closing-offset-days` (acrescentado no Infrastructure Design) | `infra/lib/parameters.ts` (raiz do repositório) | `closingOffsetParameterName(stage)`, `CLOSING_OFFSET_DEFAULT`, `CLOSING_OFFSET_ALLOWED_PATTERN`. Usado pela U4 para criar o parâmetro e pela U4, U5 e U6 para ler | P11, `infrastructure-design/infrastructure-design.md` seção 3 |
| LC-29 | Testes de integração | `vitest.integration.config.ts`, `src/shared/testing/postgres-container.ts`, script `test:integration` no pacote e tarefa no `turbo.json` | PostgreSQL 17 no Testcontainers, migrations aplicadas, `Db` sobre `pg`. Fora do `pnpm test` e do workflow de pull request | P13 |

## 2. Relações

```mermaid
flowchart LR
    Customers["customers LC-24"] --> Shared["shared LC-09, LC-16 a LC-20"]
    CustomersDb["customers drizzle LC-25"] --> Customers
    CustomersDb --> Schema["schema LC-21"]
    Cycles["cycles LC-26"] --> Values["valores LC-16"]
    Cycles -.->|so tipos| Customers
    Testing["testing LC-23"] --> Customers
    Testing --> Shared
    Integration["integracao LC-29"] --> CustomersDb
    Integration --> Migration["migration LC-22"]
    Port["CustomerInvoicesPort"] -.->|implementado na U3| Invoices["invoices U3"]
    Customers --> Port
```

### Alternativa em texto

- `customers` (LC-24) usa `shared` (valores, paginação, erros, ids, relógio). Declara `CustomerInvoicesPort`, que a U3 implementa no módulo `invoices`.
- A persistência de `customers` (LC-25) usa o módulo e o esquema das tabelas (LC-21).
- `cycles` (LC-26) usa só os tipos de valor e a conversão de fuso de LC-16, e o `ConfigError` de LC-20. De `customers`, importa só o tipo `DueDay`.
- Os dublês (LC-23) dependem de `customers` e de `shared` e só são importados por testes.
- Os testes de integração (LC-29) usam a persistência (LC-25) e a migration (LC-22).

## 3. Interfaces novas ou alteradas

Complementam `functional-design/domain-entities.md`.

```ts
// shared/logging
createLogger(deps?: { write?: (line: string) => void; base?: Pick<LogEntry, 'stage'> }): Logger
interface Logger {
  info(entry: LogEntry): void;
  error(entry: LogEntry): void;
  child(context: Pick<LogEntry, 'requestId' | 'traceId' | 'messageId'>): Logger;
}
withInvocationContext(logger: Logger, context: { awsRequestId: string }, env: Record<string, string | undefined>): Logger

// shared/values
toSaoPauloDate(instant: Date): IsoDate

// cycles
loadCycleConfig(env: Record<string, string | undefined>): CycleConfig   // ConfigError(['CLOSING_OFFSET_DAYS'])

// customers/drizzle
createDrizzleCustomerRepository(db: Db): CustomerRepository
createDrizzleCustomerUnitOfWork(
  db: Db,
  invoicesFactory: (tx: Db) => CustomerInvoicesPort,   // fornecido pela U3 no composition root
): CustomerRegistrationUnitOfWork
```

`Logger.child` é acréscimo ao contrato de `domain-entities.md` (P10). `withInvocationContext` lê `_X_AMZN_TRACE_ID` só do `env` recebido.

## 4. Dependências a instalar na U2

| Pacote | Tipo | Motivo |
|---|---|---|
| `date-fns`, `date-fns-tz`, `uuid`, `pino`, `zod` | produção | `tech-stack-decisions.md` da U2 |
| `pg`, `@types/pg`, `@testcontainers/postgresql` | desenvolvimento | P13. A U1 previa a instalação na U3 |

## 5. Verificações

| Verificação | Resultado |
|---|---|
| Todo padrão P9 a P16 tem componente | Sim (P9 e P10: LC-09. P11: LC-26. P12: LC-25, LC-21. P13: LC-29. P14: LC-23. P15: LC-28. P16: LC-24, LC-16) |
| Todo item do escopo da U2 em `unit-of-work.md` tem componente | Sim (`shared`: LC-09, LC-16 a LC-20. `customers`: LC-24, LC-25. `cycles`: LC-26. Tabelas: LC-21, LC-22) |
| Nenhum componente da U2 depende de código de outra unidade | Sim. `CustomerInvoicesPort` é só declarado, e a implementação chega pela fábrica do composition root |
| Alterações em componentes da U1 | LC-13 (ESLint, por LC-28), `vitest.shared.ts` (talvez, por LC-27), `turbo.json` (tarefa `test:integration`), `bundle-load.test.ts` (importa o `Logger`, ver `tech-stack-decisions.md` da U2), `package.json` do pacote (`exports` de `./testing`) |
