# Modelo da lógica de negócio: U3 `ledger-core`

Tipos em `domain-entities.md`. Regras em `business-rules.md`. Os algoritmos são pseudocódigo em português, sem tecnologia. Cada passo cita a regra.

## 1. Visão geral de `applyEvent`

```mermaid
flowchart TD
    A["applyEvent(evento)"] --> B["Registrar provider e log.id (ID-01)"]
    B -->|"ja existe"| D1["duplicate"]
    B -->|"novo"| C["Buscar cliente do cardId (ID-08)"]
    C -->|"sem cliente"| E1["UnknownCardError, desfaz tudo"]
    C -->|"achou"| F{"log.type"}
    F -->|"denied ou updated"| I1["ignored (ID-09)"]
    F -->|"approved"| H1["ApprovedHandler"]
    F -->|"reversed ou voided"| H2["ReversalHandler"]
    F -->|"canceled ou confirmed"| H3["StatusChangeHandler"]
    H1 --> G["Gravar outcome em processed_events (ID-05)"]
    H2 --> G
    H3 --> G
    I1 --> G
    G --> R["Confirmar a transacao e devolver o resultado"]
```

Texto alternativo: o serviço registra a chave `provider` mais `log.id`. Se ela já existe, devolve `duplicate`. Se é nova, busca o cliente do cartão. Sem cliente, lança `UnknownCardError` e a transação é desfeita. Com cliente, `denied` e `updated` terminam como `ignored`, e os demais tipos vão para o handler do tipo. Ao fim, o serviço grava o resultado em `processed_events` e confirma a transação.

## 2. `applyEvent`

```
applyEvent(event):
  cmd = toCommand(event)                        // EventCommand, eventDate = toCaptureDate(log.created)
  unitOfWork.run(scope =>
    1. se processed.tryRegister(stark, logId, type, purchaseId) = duplicate
         retorna { outcome: duplicate }
    2. customer = customers.findByCardId(cardId)
         null -> lança UnknownCardError
    3. result = despacha por type:
         denied, updated      -> { outcome: ignored }
         approved             -> approvedHandler(scope, cmd, customer)
         reversed, voided     -> reversalHandler(scope, cmd, customer)
         canceled, confirmed  -> statusChangeHandler(scope, cmd, customer)
    4. processed.setOutcome(logId, result.outcome)
    5. log.info({ eventName: 'event-applied', outcome, logId, purchaseId, entriesCreated })
    retorna result
  )
```

Todos os erros de domínio e de banco desfazem a transação (ID-04).

## 3. `ApprovedHandler`

```
approvedHandler(scope, cmd, customer):
  existing = entries.findByPurchaseId(cmd.purchaseId)
  se existe lançamento com origin = approved                      // AP-02
       lança InvalidEventError
  captureDate = cycles.toCaptureDate(cmd.purchaseCreatedAt)       // AP-01
  se cmd.amountCents >= 0:                                        // AP-04
       valores = splitInstallments(cmd.amountCents, cmd.installmentCount)
       tipo = debit
  senão:                                                          // AP-05, installmentCount = 1 por EV-06
       valores = [ abs(cmd.amountCents) ]
       tipo = credit
  alocações = invoices.allocateInstallments({ customerId, dueDay, captureDate, installmentCount: valores.length })
  lançamentos = para cada i: { kind: tipo, origin: approved, amountCents: valores[i],
                               installmentNumber: i + 1, installmentTotal: valores.length,
                               captureDate, status: approved, invoiceId: alocações[i].invoiceId,
                               cycleRule: alocações[i].cycleRule, sourceLogId: cmd.logId, ... }
  entries.insertMany(lançamentos)
  extra = pendingResolver.resolveForPurchase(scope, cmd.purchaseId, customer)   // AP-07
  retorna { outcome: applied, entriesCreated: lançamentos.length + extra }
```

O `approved` do exemplo `10000` em 3 vezes cria 3334, 3333 e 3333 nas faturas dos vencimentos seguintes (US-4.3 #1 e #2).

## 4. `ReversalHandler`

```
reversalHandler(scope, cmd, customer):
  compra = entries.findByPurchaseId(cmd.purchaseId)
  se não há lançamento com origin = approved:                     // RV-07, PD-01
       pending.save({ ...cmd, customerId: customer.id, state: pending })
       retorna { outcome: pending }
  se compra.cardId != cmd.cardId                                  // RV-08
       lança InvalidEventError
  se algum lançamento da compra está canceled                     // RV-10
       retorna { outcome: ignored }
  se a compra é um crédito do lojista (origin = approved e kind = credit)   // RV-09
       lança InvalidReversalError
  parcelas = débitos da compra, ordenados por installmentNumber
  restantes = para cada parcela: valor - soma(créditos reversal da parcela)  // RV-01
  total = soma(restantes)
  se cmd.type = voided:                                           // RV-02
       crédito = total
  senão:                                                          // RV-03, RV-04
       se cmd.amountCents > total  -> lança InvalidReversalError
       crédito = total - cmd.amountCents   // amountCents = 0 estorna tudo
  se crédito = 0
       retorna { outcome: ignored }
  porParcela = allocateReversal(restantes, crédito)               // RV-06
  para cada parcela i com porParcela[i] > 0:
       alocação = invoices.allocateCredit({ customerId, dueDay, installmentInvoiceId: parcela.invoiceId, eventDate: cmd.eventDate })
       cria crédito { kind: credit, origin: reversal, amountCents: porParcela[i],
                      installmentNumber, installmentTotal, captureDate: parcela.captureDate,   // RF-35
                      status: approved, invoiceId: alocação.invoiceId, cycleRule: alocação.cycleRule }
  entries.insertMany(créditos)
  retorna { outcome: applied, entriesCreated: créditos.length }
```

Exemplo do S34: parcelas 3334, 3333 e 3333 e `reversed` com `issuerAmount` 6000. Restante 10000, crédito 4000, créditos por parcela 0, 667 e 3333. Com `reversed` de `issuerAmount` 0, o crédito é 10000.

## 5. `StatusChangeHandler`

```
statusChangeHandler(scope, cmd, customer):
  compra = entries.findByPurchaseId(cmd.purchaseId)
  se não há lançamento com origin = approved:                     // ST-07
       pending.save({ ...cmd, customerId: customer.id, state: pending })
       retorna { outcome: pending }
  se compra.cardId != cmd.cardId -> lança InvalidEventError       // ST-06
  mudou = entries.updateStatus(cmd.purchaseId, cmd.type = canceled ? canceled : confirmed)   // ST-03, ST-04
  retorna mudou > 0 ? { outcome: applied, entriesCreated: 0 } : { outcome: ignored }
```

`updateStatus(canceled)` troca para `canceled` todo lançamento da compra que ainda não está `canceled`. `updateStatus(confirmed)` troca só os de `origin = approved` com status `approved`, e nada muda se a compra já estiver `canceled`.

Tabela de transições do status derivado (ST-02):

| Status atual | Chega `confirmed` | Chega `canceled` |
|---|---|---|
| `approved` | `confirmed` | `canceled` |
| `confirmed` | `confirmed` (`ignored`) | `canceled` |
| `canceled` | `canceled` (`ignored`) | `canceled` (`ignored`) |

## 6. `PendingEventResolver`

```
resolveForPurchase(scope, purchaseId, customer):
  criados = 0
  para cada p em pending.findPendingByPurchaseId(purchaseId)       // ordem log.created, log.id (PD-05)
       cmd = toCommand(p)
       tente
            resultado = p.type em (reversed, voided) ? reversalHandler(scope, cmd, customer)
                                                      : statusChangeHandler(scope, cmd, customer)
            estado = resultado.outcome = applied ? applied : ignored
            pending.resolve(p.logId, estado, null)
            criados += resultado.entriesCreated
       capture InvalidReversalError ou InvalidEventError como e       // PD-07
            pending.resolve(p.logId, rejected, motivo(e))
            log.error({ eventName: 'pending-rejected', errorName, logId, purchaseId })
  retorna criados
```

Os handlers acham a compra porque os lançamentos do `approved` já foram gravados na mesma transação. O pendente nunca volta a `pending` por este caminho (um `resultado.outcome` de `pending` não ocorre, pois a compra existe).

Mapa de motivos: `InvalidReversalError` por restante vira `reversal-exceeds-remaining`, por crédito do lojista vira `merchant-credit-not-reversible`, e `InvalidEventError` vira `card-mismatch`. A diferença entre os dois `InvalidReversalError` sai de um campo `reason` do erro, que não carrega valor de entrada.

## 7. `splitInstallments` e `allocateReversal`

```
splitInstallments(total, count):
  RangeError se total não é inteiro seguro ou é negativo, ou count não é inteiro maior ou igual a 1
  base = floor(total / count)
  resto = total - base * count
  retorna [ base + resto, base, base, ... ]      // count itens

allocateReversal(remaining, credit):
  RangeError se credit é negativo, não é inteiro seguro, se algum restante é negativo,
               ou se credit > soma(remaining)
  créditos = remaining.map(() => 0)
  falta = credit
  para i de último até primeiro enquanto falta > 0:
       créditos[i] = min(remaining[i], falta)
       falta -= créditos[i]
  retorna créditos
```

## 8. Alocação em fatura

```mermaid
flowchart TD
    S["allocateInstallments(captura, n)"] --> B1["Achar o ciclo base (AL-03)"]
    B1 --> L["Para cada parcela i de 1 a n"]
    L --> V["vencimento = advanceCycle(base, i - 1)"]
    V --> F{"Fatura do vencimento"}
    F -->|"aberta ou inexistente"| U["Usar ou criar. regra regular"]
    F -->|"fechada"| N["Avancar um ciclo e repetir"]
    N --> F2{"Fatura do novo vencimento"}
    F2 -->|"fechada"| N
    F2 -->|"aberta ou inexistente"| U2["Usar ou criar. regra late-arrival-shift"]
```

Texto alternativo: para cada parcela, calcula-se o vencimento do ciclo previsto. Se a fatura dele está aberta ou não existe, ela é usada (ou criada) com a regra `regular`. Se está fechada, o algoritmo avança um ciclo por vez até achar uma fatura aberta ou inexistente, e usa a regra `late-arrival-shift`.

```
cicloBase(customerId, dueDay, captureDate):               // AL-03
  f = repository.findCovering(customerId, captureDate, lock = true)
  se f existe: retorna ciclo { dueDate: f.dueDate, closingDate: f.closingDate, startDate: f.startDate }
  senão:       retorna cycles.resolveCycle(captureDate, dueDay)

obterOuCriar(customerId, ciclo):                           // AL-01, AL-03, AL-11
  f = repository.findByCustomerAndDueDate(customerId, ciclo.dueDate, lock = true)
  se f existe: retorna f
  anterior = repository.findLastClosingBefore(customerId, ciclo.dueDate)
  inicio = anterior != null ? max(ciclo.startDate, anterior + 1 dia) : ciclo.startDate
  retorna repository.insertIfAbsent({ customerId, dueDate: ciclo.dueDate, closingDate: ciclo.closingDate,
                                      startDate: inicio, status: open })

primeiraAberta(customerId, dueDay, ciclo):                 // usado por AL-04 e AL-08
  repete
       f = obterOuCriar(customerId, ciclo)
       se f.status = open: retorna f
       ciclo = cycles.advanceCycle(ciclo, 1, dueDay)       // com as datas do calculador

allocateInstallments({ customerId, dueDay, captureDate, installmentCount }):
  base = cicloBase(customerId, dueDay, captureDate)
  para i de 1 até installmentCount:
       previsto = cycles.advanceCycle(base, i - 1, dueDay)
       f = primeiraAberta(customerId, dueDay, previsto)
       regra = f.dueDate = previsto.dueDate ? regular : late-arrival-shift
       resultado[i] = { invoiceId: f.id, dueDate: f.dueDate, cycleRule: regra }

allocateCredit({ customerId, dueDay, installmentInvoiceId, eventDate }):
  parcela = repository.findById(installmentInvoiceId, lock = true)
  se parcela.status = open
       retorna { invoiceId: parcela.id, dueDate: parcela.dueDate, cycleRule: regular }       // AL-06
  f = repository.findOldestOpen(customerId, lock = true)                                       // AL-08
  se f não existe
       f = primeiraAberta(customerId, dueDay, cicloBase(customerId, dueDay, eventDate))
  retorna { invoiceId: f.id, dueDate: f.dueDate, cycleRule: closed-invoice-credit }            // AL-07
```

Detalhe de `obterOuCriar`: `advanceCycle` não vê as datas gravadas, só o calculador. Quando um ciclo avançado já tem fatura (com datas gravadas), a fatura gravada é usada e o ciclo do calculador só dá o vencimento (AL-03). A busca por vencimento é pela data de vencimento, que é sempre o dia do cliente (CY-03), e por isso é igual nos dois lados.

## 9. Total e consultas

```
sumByInvoiceIds(ids):                                      // TT-01, TT-04
  linhas = SELECT invoice_id,
                  SUM(CASE kind WHEN debit THEN amount_cents ELSE -amount_cents END)
           FROM ledger_entries
           WHERE invoice_id IN ids AND status <> canceled
           GROUP BY invoice_id
  retorna mapa com 0 para os ids sem linha

listByCustomer(customerId, { cursor, limit }):             // QR-01
  posição = cursor ? decodeCursor(invoices, cursor) : nenhuma
  faturas = SELECT ... WHERE customer_id = customerId AND (dueDate > posição.dueDate)
            ORDER BY due_date ASC LIMIT limit + 1
  abertas = faturas com status = open
  totais = sumByInvoiceIds(ids das abertas)                // uma consulta para a página
  total de cada fatura = status = open ? totais[id] : closed_total_cents
  nextCursor = houve limit + 1 ? encodeCursor(invoices, { dueDate do último }) : null

listEntriesByInvoice(invoiceId, page):                     // QR-02
  ORDER BY capture_date, purchase_id, installment_number, id, com comparação de tupla para o cursor

listPendingEvents(page, filter):                           // QR-03
  WHERE state = pending AND (filter.types ausente OU log_type IN filter.types)
  ORDER BY event_created_at, log_id, com comparação de tupla para o cursor
```

A página de consulta de lançamentos limita o tamanho da resposta a menos de 1 MB (RF-51). O teto de `limit` é da U6.

## 10. Fluxos de exemplo

```mermaid
sequenceDiagram
    participant C as Consumidor
    participant S as ApplyEventService
    participant H as Handlers
    participant I as InvoiceAllocator
    participant D as Banco

    C->>S: applyEvent(reversed, restante 0)
    S->>D: registrar log.id
    S->>D: buscar cliente do cartao
    S->>H: reversalHandler
    H->>D: buscar lancamentos da compra
    H-->>S: pending (sem compra)
    S->>D: salvar pendente e outcome pending
    C->>S: applyEvent(approved)
    S->>D: registrar log.id
    S->>H: approvedHandler
    H->>I: allocateInstallments
    I->>D: obter ou criar faturas
    H->>D: gravar debitos
    H->>H: resolveForPurchase
    H->>I: allocateCredit
    H->>D: gravar credito e resolver pendente
    S->>D: outcome applied
```

Texto alternativo: o consumidor entrega primeiro um estorno. O serviço registra o `log.id`, busca o cliente, não acha a compra e guarda o pendente com outcome `pending`. Depois chega o `approved`. O serviço registra o `log.id`, aloca as parcelas, grava os débitos, aplica o pendente (aloca o crédito e o grava), marca o pendente como resolvido e grava o outcome `applied`.

## 11. Propriedades testáveis (PBT-01)

Cada propriedade guia um arquivo `*.property.test.ts`, com testes de exemplo em arquivo separado (PBT-10). A numeração `P-` continua na Code Generation da U3.

| Componente | Categoria | Propriedade | Cenários |
|---|---|---|---|
| `splitInstallments` | Invariante | Para todo total maior ou igual a 0 e `count` de 1 a 24: soma igual ao total, todas as parcelas inteiras e maiores ou iguais a 0, só a primeira difere das outras, e por menos de `count` | S33 |
| `splitInstallments` | Oracle | Resultado igual ao de uma distribuição ingênua, centavo a centavo, sobrando para a parcela 1 | S33 |
| `allocateReversal` | Invariante | Soma dos créditos igual ao crédito pedido. Nenhum crédito passa do restante da parcela. Uma parcela só recebe crédito se todas as seguintes foram zeradas | S34 |
| `allocateReversal` | Oracle | Resultado igual ao de uma implementação ingênua, de 1 centavo por vez, da última parcela para a primeira | S34 |
| `allocateReversal` | Invariante | `credit` maior que a soma, ou negativo, lança `RangeError` e nunca outro erro | US-2.4 #3 |
| `starkEventSchema` | Round-trip | Para todo evento gerado, `parseStarkEvent(JSON.stringify(e))` devolve `e` | S05, S08 |
| `starkEventSchema` | Invariante | Todo corpo gerado com campo obrigatório ausente, fora do formato, `installmentCount` fora de 1 a 24, ou `issuerAmount` negativo em estorno lança `InvalidEventError`, e nenhuma mensagem de erro contém o valor recebido | US-1.2, US-4.3 #5 |
| `applyEvent` | Idempotência | Aplicar o mesmo evento duas vezes deixa o mesmo estado e devolve `duplicate` na segunda, para todo tipo de evento | S13, S14, S20 a S23 |
| `applyEvent` | Comutatividade | Para uma compra e um conjunto de estornos e eventos de status, qualquer ordem de chegada dá o mesmo **estado efetivo**: totais por fatura, lançamentos não `canceled` com seus valores, status derivado da compra e lista de pendentes. Vale com os estornos da mesma compra em ordem de `log.created` entre si (U3-G) e sem fechamento no meio. A comparação não exige lançamentos `canceled` idênticos, porque um estorno depois de `canceled` é `ignored` (RV-10) e antes dele vira crédito `canceled` | S09, S10, S25 a S27 |
| `applyEvent` | Invariante | Uma compra aprovada e seus estornos aplicados nunca deixam crédito acumulado maior que o débito original, e o restante da compra nunca é negativo | S16 a S18 |
| `allocateInstallments` | Invariante | Toda parcela fica em fatura aberta do cliente. As faturas do cliente nunca se sobrepõem. Sem deslocamento, a fatura da parcela 1 cobre a data de captura | S29 a S31, S33 |
| `allocateInstallments` e `allocateCredit` | Invariante | Nenhum lançamento novo entra em fatura fechada (AL-09) | S36, S37 |
| `sumByInvoiceIds` | Invariante | O total de uma fatura é igual a débitos menos créditos não `canceled` dos seus lançamentos e não depende de outras faturas | S38 |
| Ledger e faturas | Stateful (modelo) | Sequências aleatórias de comandos (compras à vista, parceladas e negativas, estornos, `voided`, `canceled`, `confirmed`, reentregas, fechamento simulado de uma fatura) comparadas, depois de cada comando, com um modelo em memória simples: totais, lançamentos, status e pendentes | S15, S35, S36, S38 |
| Faturas fechadas | Invariante | Nenhum evento aplicado depois do fechamento muda o total gravado nem o valor dos lançamentos da fatura fechada | S36, S37 |
| Consultas paginadas | Invariante | Percorrer todas as páginas, para todo `limit` válido, devolve cada item uma vez e na ordem definida em QR-01 a QR-03 | S28, S43, S45 |

Componentes sem propriedade própria: `LedgerEntryRepository`, `ProcessedEventStore` e `PendingEventStore`. Eles têm testes de contrato, rodados contra o dublê em memória e contra o PostgreSQL (Testcontainers), como na U2.

## 12. Verificação do modelo

| Verificação | Resultado |
|---|---|
| Todo `log.type` tem caminho definido | Sim: `approved` (3), `reversed` e `voided` (4), `canceled` e `confirmed` (5), `denied` e `updated` (2, ID-09) |
| Todo item em aberto da U3 está resolvido | Sim, ver seção 13 de `business-rules.md` |
| Toda história primária da U3 tem regra e cenário | Sim, ver seção 13 de `business-rules.md` |
| Nenhum passo grava `holderName`, payload ou `merchantAmount` | Sim (EV-02, EV-07, AP-06) |
