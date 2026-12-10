# Padrões de NFR Design: U2 `domain-base`

Base: `construction/domain-base/nfr-requirements/` (NFR-DMB-01 a NFR-DMB-20), `construction/domain-base/functional-design/`, as respostas Q1 a Q3 do `construction/plans/domain-base-nfr-design-plan.md` (todas A) e os padrões P1 a P8 da U1 (`construction/foundation/nfr-design/nfr-design-patterns.md`), que continuam valendo.

A numeração continua a da U1 (P9 em diante). Os componentes estão em `logical-components.md`.

## 1. Resumo das decisões

| Tema | Decisão | Origem |
|---|---|---|
| Log sem dados pessoais | Três camadas: tipo das chaves no compilador, lista de permissão em execução e `redact` do `pino` | P6 da U1, SH-07, NFR-DMB-08 |
| Contexto do log | `Logger` filho por invocação com `requestId` e `traceId` | Q1 = A |
| Testes de integração | Comando `pnpm test:integration`, fora do `pnpm test` e do workflow de pull request | Q2 = A |
| Dublês de teste | Exportados por `@engine/domain/testing`, junto com os geradores | Q3 = A |
| Configuração do ciclo | `loadCycleConfig` na inicialização, valor do SSM resolvido na implantação | NFR-DMB-12, NFR-DMB-13 |
| Cadastro | Unidade de trabalho com `db.transaction`, trava `FOR UPDATE` e restrições do banco como última barreira | CU-12, NFR-DMB-04, NFR-DMB-05 |
| Fronteiras entre módulos | Regras do ESLint por pasta | NFR-DMB-01, NFR-DMB-18 |

## 2. Padrões

### P9. Log em três camadas (refina o P6 da U1)

**Problema.** O P6 da U1 previa duas camadas: um tipo com as chaves permitidas e o `redact` do `pino`. O Functional Design da U2 acrescentou a lista de permissão em execução (SH-07), porque um objeto espalhado (`...event`) passa pelo compilador.

**Padrão.**

- Camada 1, compilador: `LOG_ALLOWED_KEYS` é um vetor `as const`. O tipo `LogEntry` só aceita essas chaves. Chave literal fora da lista não compila.
- Camada 2, execução: o `Logger` percorre a entrada até o terceiro nível e descarta as chaves fora da lista (SH-07, SH-09). A linha ganha `droppedKeys`.
- Camada 3, `redact` do `pino`: `holderName`, `name`, `cardId`, `cardEnding`, `purchase`, `payload`, `body`, `rawBody` e `authorization`, no primeiro e no segundo nível (`x` e `*.x`). O valor vira `[REDACTED]`.
- Erros: só `errorName`. A mensagem do erro não é registrada.

**Lista final de `LOG_ALLOWED_KEYS`** (fecha a lista que o P6 deixou para a U2 e substitui a lista inicial do SH-08):

`eventName`, `eventType`, `outcome`, `errorName`, `requestId`, `traceId`, `stage`, `logId`, `messageId`, `purchaseId`, `invoiceId`, `entryId`, `customerId`, `referenceDate`, `count`, `entriesCreated`, `closedCount`, `failures`, `durationMs`.

**Ajustes em relação aos documentos aprovados.**

| Ajuste | Motivo |
|---|---|
| A chave do nome do evento de log passa de `event` (SH-08) para `eventName` | O P6 da U1 põe `event` no `redact`, para cobrir o payload da Stark. Com a mesma chave nas duas listas, o nome do evento de log seria apagado |
| `cardId` sai da lista (estava no P6 da U1) e entra no `redact` | O SH-08, aprovado depois, deixa `cardId` fora do log. O `cardId` liga o cartão a uma pessoa |
| `eventType` (o `log.type` da Stark), `entryId` e `stage` entram, vindos do P6. `requestId` e `traceId` entram pela Q1 | Chaves sem dado pessoal, úteis para diagnóstico |
| `errorCode` do P6 fica fora | Nenhum erro do domínio tem código além do `name` |
| O `timestamp` é o do `pino` (`isoTime`), e não o do `Clock` (SH-09) | O horário da linha é o do processo. O `Clock` continua sendo a fonte do horário de negócio |

**Teste.** P-12 e P-13. Um teste com chave literal fora da lista falha no `typecheck` (arquivo com `@ts-expect-error`). Um teste desliga a camada 2 e confere que a camada 3 ainda apaga as chaves do `redact`.

### P10. Contexto por invocação (Q1 = A)

**Problema.** Sem um identificador comum, não dá para ligar a linha de log ao rastro do X-Ray nem às outras linhas da mesma invocação.

**Padrão.**

- O `Logger` raiz é criado uma vez no escopo do módulo da Lambda (como o cliente do banco no P1).
- No início de cada invocação, o handler chama `logger.child({ requestId, traceId })`. `requestId` vem de `context.awsRequestId`. `traceId` é o trecho `Root=` de `_X_AMZN_TRACE_ID`, lido no início da invocação, porque a variável muda a cada invocação.
- `withInvocationContext(logger, context, env)` em `shared/logging` monta o filho. Fora da Lambda (CLI, testes), as duas chaves ficam ausentes.
- O consumidor da SQS (U4) cria também um filho por registro, com `messageId`.

**Teste.** Exemplo com contexto e `_X_AMZN_TRACE_ID` simulados: a linha traz as duas chaves. Sem a variável, a linha não traz `traceId` e não há erro.

### P11. Configuração do ciclo resolvida na implantação e validada na inicialização (NFR-DMB-12, NFR-DMB-13)

**Padrão.**

- Implantação: o CDK lê o parâmetro do SSM `/card-invoice-engine/<stage>/closing-offset-days` por referência resolvida pelo CloudFormation e põe o valor em `CLOSING_OFFSET_DAYS` nas Lambdas que usam ciclos. Quem cria o parâmetro fica no Infrastructure Design da U2.
- Inicialização: o composition root chama `loadCycleConfig(process.env)` e `createCycleCalculator(config)` uma vez, no escopo do módulo. Valor ausente, vazio, não inteiro ou fora de 1 a 20 lança `ConfigError(['CLOSING_OFFSET_DAYS'])`, e a Lambda falha na inicialização, sem processar nenhum evento com um valor errado.
- Domínio: o `CycleCalculator` recebe a configuração pronta e nunca lê o ambiente.

**Teste.** Exemplos e propriedade no formato de `load-db-config`: com qualquer inteiro de 1 a 20 a configuração é igual à entrada. Com qualquer outro texto, o erro lista só o nome da variável, e a mensagem não contém o valor.

### P12. Cadastro transacional com trava e restrições do banco (CU-12, NFR-DMB-04, NFR-DMB-05)

**Problema.** O upsert lê (cliente, donos dos cartões, faturas) e depois grava. Duas execuções da seed ao mesmo tempo, ou um evento que cria a primeira fatura no meio do cadastro, podem levar a um estado que nenhuma das regras permite.

**Padrão.**

- `createDrizzleCustomerUnitOfWork(db)` implementa `CustomerRegistrationUnitOfWork` com `db.transaction`. O escopo entregue ao serviço tem um `CustomerRepository` ligado à transação e o `CustomerInvoicesPort` ligado à mesma transação (a implementação do port é da U3, recebida por fábrica).
- `findByNameKey(nameKey, lock = true)` usa `SELECT ... FOR UPDATE`. Uma segunda chamada com o mesmo nome espera a primeira terminar.
- Cliente novo não tem linha para travar. Dois cadastros simultâneos do mesmo nome novo são separados pelo `UNIQUE (name_key)`: o segundo falha, e rodar a seed de novo devolve `unchanged` (CU-09).
- O banco repete as regras: `UNIQUE (name_key)`, chave primária em `cards.card_id`, `CHECK` do vencimento e chave estrangeira. Uma falha de lógica no serviço vira erro de restrição, e nunca dado inconsistente.
- Falha transitória da Data API: P1 da U1 (repetição do SDK, depois erro). A transação é desfeita, e a seed pode ser repetida.
- A corrida entre a troca do vencimento e a criação da primeira fatura (seção 4 de `business-rules.md`) continua para o NFR Design da U3. Este padrão já deixa a linha do cliente travada durante o cadastro, que é a metade que cabe à U2.

**Teste.** P-14 e P-15 no repositório em memória. Integração (P13): duas chamadas simultâneas com o mesmo nome existente terminam uma depois da outra. Violação de cada restrição gera erro e não grava nada.

### P13. Testes de integração em comando separado (Q2 = A, NFR-DMB-20)

**Padrão.**

- Arquivos `*.integration.test.ts`, ao lado do código, excluídos do `pnpm test`.
- `vitest.integration.config.ts` no `packages/domain` inclui só esses arquivos. Sobe um PostgreSQL 17 pelo `@testcontainers/postgresql`, aplica as migrations com o migrador do Drizzle para `node-postgres` e cria um `Db` sobre `pg`.
- Script `test:integration` no pacote e tarefa do Turborepo sem cache, fora do workflow de pull request. O Build and Test decide quando entra no CI.
- Sem Docker, o comando falha com mensagem clara. O `pnpm test` padrão não depende de Docker.
- Esta etapa põe `pg` e `@testcontainers/postgresql` como dependências de desenvolvimento do `packages/domain` na U2 (a U1 previa a instalação na U3).

**Teste.** O próprio comando. Na Code Generation, rodado localmente uma vez com Docker.

### P14. Dublês de teste compartilhados (Q3 = A)

**Padrão.**

- `packages/domain/src/shared/testing/` guarda os geradores (PBT-07) e os dublês: `createInMemoryCustomerStore()` (repositório, unidade de trabalho com desfazer em caso de erro e o `CustomerInvoicesPort` configurável), `createFixedClock(instant)`, `createSequentialIdGenerator()` (UUID v7 válidos e crescentes, previsíveis) e `createMemoryLogWriter()` (guarda as linhas para inspeção).
- A unidade de trabalho em memória copia o estado no início e o restaura se o trabalho lançar erro. Assim P-15 prova o desfazer sem banco.
- `@engine/domain/testing` passa a apontar para `src/shared/testing/index.ts`, que exporta geradores e dublês. A U3 e a U8 reaproveitam.
- O ESLint proíbe importar `@engine/domain/testing` e `shared/testing` fora de arquivos de teste. O código de produção nunca carrega um dublê.
- A pasta continua fora da medição de cobertura (U1).

**Teste.** Os testes de `customers` usam os dublês. Um teste de contrato roda o mesmo conjunto de exemplos contra o repositório em memória (no `pnpm test`) e contra o do Drizzle (no `test:integration`), para os dois se comportarem igual.

### P15. Fronteiras de módulo verificadas pelo lint (NFR-DMB-01, NFR-DMB-18)

**Padrão.** Regras `no-restricted-imports` por pasta em `eslint.config.js`:

| Pasta | Não pode importar |
|---|---|
| `src/cycles/**` | `shared/db`, `shared/aws`, `shared/observability`, `shared/logging`, `shared/time`, `shared/ids`, `drizzle-orm`, `pino`, `uuid`. De `customers`, só tipos (`allowTypeImports`) |
| `src/customers/**` | `invoices`, `ledger` e `cycles` |
| `src/shared/**` | Nenhum módulo (`customers`, `cycles`, `invoices`, `ledger`) |
| Todo código fora de teste | `@engine/domain/testing` e `src/shared/testing` |

**Teste.** `pnpm lint`. Um arquivo de fixture com cada importação proibida, conferido pelo `ESLint` em um teste, prova que as regras disparam.

### P16. Validação que não vaza valores (NFR-DMB-09, NFR-DMB-19)

**Padrão.**

- `registerCustomerInputSchema` (Zod) em `customers`. `parseRegisterCustomerInput(input)` chama `safeParse` e, em caso de erro, lança `RangeError` com o caminho do primeiro problema e um texto fixo da regra (por exemplo, `dueDay: deve ser 5, 10, 15, 20 ou 25`). A mensagem original do Zod não é usada, porque pode citar o valor recebido.
- `assertCents`, `assertIsoDate` e as funções de `cycles` seguem a mesma forma de mensagem.

**Teste.** Propriedade de NFR-DMB-09: para toda entrada inválida com a sentinela `TITULAR-SENTINELA-LGPD` em um campo, a mensagem do erro não contém a sentinela.

## 3. Rastreabilidade

| NFR | Padrão |
|---|---|
| NFR-DMB-01 | P15 |
| NFR-DMB-02, NFR-DMB-03 | Sem padrão próprio (seção 1 do plano) |
| NFR-DMB-04, NFR-DMB-05 | P12 |
| NFR-DMB-06, NFR-DMB-07 | P9 (o `Logger` nunca lança erro, destino síncrono) |
| NFR-DMB-08, NFR-DMB-10 | P9, P10 |
| NFR-DMB-09 | P16 |
| NFR-DMB-11 | Regras SH-04 e SH-05 (sem padrão novo) |
| NFR-DMB-12, NFR-DMB-13 | P11 |
| NFR-DMB-14 | P11 (fuso só pelo nome IANA, dentro do `CycleCalculator`) |
| NFR-DMB-15 | `logical-components.md`, LC-27 |
| NFR-DMB-16, NFR-DMB-17 | P14 (geradores e dublês) |
| NFR-DMB-18 | P15 |
| NFR-DMB-19 | P16 |
| NFR-DMB-20 | P13, P14 |

## 4. Conformidade com as extensões

| Regra | Situação |
|---|---|
| Security Baseline, Resiliency Baseline | Desabilitadas, não verificadas |
| PBT-07 (geradores) | P14 fixa o local e a exportação dos geradores |
| PBT-08 (semente) | Herdada da U1 (`FC_SEED`) |
| PBT-10 (testes complementares) | P14 (teste de contrato com os mesmos exemplos nos dois repositórios) |
| PBT-01 a PBT-06, PBT-09 | Sem mudança nesta etapa |
