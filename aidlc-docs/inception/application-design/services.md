# Serviços

Serviços de aplicação, orquestração e fronteiras de transação. Assinaturas em `component-methods.md`. Regras detalhadas no Functional Design.

## 1. Catálogo de serviços

| Serviço | Módulo | Tipo | Responsabilidade | Transação |
|---|---|---|---|---|
| `ApplyEventService` | `ledger` | Escrita, orquestrador | Aplicar um evento Stark ao ledger | Uma por evento |
| `StarkEventConsumer` | `ledger` | Adaptador de entrada | Validar, ordenar e entregar eventos ao `ApplyEventService` | Nenhuma |
| `InvoiceAllocator` | `invoices` | Escrita, chamado pelo orquestrador | Criar fatura e alocar débitos e créditos | Herda a do `ApplyEventService` |
| `InvoiceClosingService` | `invoices` | Escrita | Fechar faturas e gravar o total | Uma por fatura |
| `CustomerService` | `customers` | Escrita e busca | Cadastrar (seed) e buscar cliente por cartão | Herda a do chamador, ou própria no seed |
| `CustomerQueryService` | `customers` | Leitura | Listar e consultar clientes | Nenhuma |
| `InvoiceQueryService` | `invoices` | Leitura | Listar e consultar faturas, com total | Nenhuma |
| `LedgerQueryService` | `ledger` | Leitura | Listar lançamentos de uma fatura | Nenhuma |
| `PendingEventQueryService` | `ledger` | Leitura | Listar estornos pendentes | Nenhuma |
| Serviço de simulação | `apps/simulator` e `apps/cli` | Ferramenta | Montar, assinar e enviar cenários | Nenhuma |

## 2. `ApplyEventService` (Q3 = A)

É o único ponto que decide a ordem das etapas de um evento. Chama `customers`, `cycles` e `invoices` por portas injetadas no `ApplyEventScope`. Todas as portas e repositórios do escopo usam a mesma transação.

### 2.1 Sequência

```
applyEvent(event)
  unitOfWork.run(scope =>
    1. scope.processed.tryRegister(provider = stark, log.id)
         duplicate -> retorna { outcome: duplicate }           (sucesso, RF-11)
    2. log.type = denied ou updated
         -> retorna { outcome: ignored }                        (registro já feito, RF-24)
    3. scope.customers.findByCardId(cardId)
         nenhum -> lança UnknownCardError                       (desfaz, DLQ, RF-06)
    4. despacha por log.type:
         approved           -> ApprovedHandler
         reversed, voided   -> ReversalHandler
         canceled, confirmed-> StatusChangeHandler
  )
```

A ordem dos passos 2 e 3 para `denied` e `updated` com cartão desconhecido depende do IA-07, a resolver no Functional Design.

### 2.2 `ApprovedHandler`

1. `scope.cycles.toCaptureDate(purchase.created)`.
2. `splitInstallments(issuerAmount, installmentCount)`.
3. `scope.invoices.allocateDebits(...)`, uma alocação por parcela.
4. `scope.entries.insertMany(...)`, um débito por parcela, com a regra de ciclo devolvida pela alocação.
5. `PendingEventResolver.resolveForPurchase(...)`: aplica os pendentes da compra na mesma transação, sem duplicar (RF-27).
6. Retorna `{ outcome: applied }`.

### 2.3 `ReversalHandler`

1. `scope.entries.findByPurchaseId(purchaseId)`. Sem débitos: `scope.pending.save(...)` e retorna `{ outcome: pending }` (RF-26).
2. Calcula o valor ainda abatível de cada parcela (parcela menos créditos já aplicados).
3. `allocateReversal(remaining, issuerAmount)`. Estorno maior que o abatível lança `InvalidReversalError` e desfaz a transação (RF-36).
4. Para cada parcela com crédito maior que zero: `scope.invoices.allocateCredit(...)` e um crédito em `scope.entries.insertMany(...)`, com a data de captura original (RF-35).
5. Retorna `{ outcome: applied }`.

### 2.4 `StatusChangeHandler`

- Com compra: `scope.entries.updateStatusByPurchaseId(...)`. Sem lançamento novo (RF-22, RF-23).
- Sem compra: `scope.pending.save(...)` e retorna `{ outcome: pending }` (RF-29, sujeito ao IA-04).

### 2.5 Fronteira de transação

- O composition root do consumidor monta `ApplyEventUnitOfWork`: abre a transação do Drizzle (`db.transaction`), cria os repositórios e as portas ligados a ela e entrega o `ApplyEventScope`.
- Qualquer erro lançado desfaz a transação inteira, inclusive o registro do passo 1. O evento volta para a SQS e, depois das retentativas, vai para a DLQ.
- A constraint `UNIQUE` em `processed_events` decide a corrida entre duas entregas simultâneas do mesmo `log.id`. A perdedora vê `duplicate` e termina com sucesso (US-2.2, critério 3).
- A fatura é lida com bloqueio de linha (`FOR UPDATE`) na alocação. O fechamento usa o mesmo bloqueio. Assim, um lançamento que chega durante o fechamento entra antes ou depois do fechamento, nunca no meio. Detalhes no NFR Design.

### 2.6 Resultado e erros

| Situação | Resultado | Efeito no consumidor |
|---|---|---|
| Aplicado | `applied` | Sucesso |
| `log.id` já processado | `duplicate` | Sucesso |
| `denied` ou `updated` | `ignored` | Sucesso |
| Estorno ou status sem compra | `pending` | Sucesso |
| Cartão sem cliente | `UnknownCardError` | Item em `batchItemFailures`, DLQ |
| Estorno maior que o abatível | `InvalidReversalError` | Item em `batchItemFailures`, DLQ |
| Erro de banco ou transitório | Erro genérico | Item em `batchItemFailures`, retentativa |

## 3. `StarkEventConsumer`

1. Para cada registro: `JSON.parse` e `starkEventSchema.parse`. Falha de validação entra em `batchItemFailures` (RF-04).
2. Ordena os eventos válidos por `log.created`, com `log.id` como desempate para a ordem ser determinística (RF-05, US-1.3).
3. Chama `applyEvent` em sequência. Erro entra em `batchItemFailures` e o lote segue (RNF-CON-01).
4. Registra só `messageId` e o nome do erro (RF-15).

Requer `ReportBatchItemFailures` habilitado no event source mapping (Infrastructure Design).

## 4. `InvoiceAllocator`

- `allocateDebits`: resolve o ciclo da captura com `CycleCalculator.resolveCycle`. A parcela `i` usa `advanceCycle(cycle, i)`. Busca a fatura do cliente e do vencimento com bloqueio. Se não existir, cria (RF-30). Se estiver fechada, desloca para o ciclo seguinte até achar uma fatura aberta e devolve `cycleRule = late-arrival-shift` (RF-38).
- `allocateCredit`: se a fatura da parcela estiver aberta, usa essa fatura. Se estiver fechada, usa a fatura aberta do ciclo que contém `referenceDate`, criando-a se for preciso, e devolve `cycleRule = closed-invoice-credit` (RF-35).
- Não calcula nem altera total. O total vem da soma de lançamentos (Q5 = A).

## 5. `InvoiceClosingService` (Q4 = A, Q5 = A)

```
closeDueInvoices(referenceDate)
  repeat em lotes:
    ids = repository.findOpenDueUntil(referenceDate, limit)        (fora da transação)
    para cada fatura, em transação própria:
      fatura = lê com bloqueio. Se já estiver fechada, ignora.
      total = totals.sumByInvoiceIds([id])
      repository.markClosed(id, total, agora)     (UPDATE condicionado a status = open)
  retorna { referenceDate, closedInvoiceIds, failures }
```

- Idempotência: `markClosed` só atua em fatura aberta. Segunda execução com a mesma data não altera nada (RF-42, US-5.3).
- Duas execuções simultâneas: o bloqueio de linha e o `UPDATE` condicionado fazem cada fatura fechar uma vez.
- Falha em uma fatura não impede as outras. O handler do job lança erro no fim se houver falhas.
- Não envia notificação (RF-43).
- Data de referência padrão do agendamento: o dia anterior em `America/Sao_Paulo`. O agendador roda depois da meia-noite, quando o dia de fechamento já terminou. O horário exato fica no Infrastructure Design (IA-06).

## 6. Serviços de consulta (Q6 = A)

- Cada `*QueryService` lê com o `Db` do cliente Drizzle, sem passar pelos repositórios de escrita.
- Listas usam paginação por cursor, com ordem estável e `limit` com teto, para ficar abaixo de 1 MB por resposta da Data API.
- `InvoiceQueryService` calcula o total das faturas abertas com `InvoiceTotalsPort.sumByInvoiceIds` em uma consulta para a página inteira. Para faturas fechadas, devolve o valor gravado.
- A API é somente leitura. Nenhuma rota de consulta altera dados.

## 7. Composition roots

Cada Lambda monta suas dependências na inicialização (fora do handler, para reaproveitar entre invocações).

| Lambda | Monta | Segredos e parâmetros |
|---|---|---|
| `apps/api` | `QueryService` dos quatro módulos, `starkWebhookRoute`, `verifySignature`, cliente SQS | Chave pública Stark (SSM), URL da fila, credenciais do Aurora (Secrets Manager) |
| `apps/consumer` | `ApplyEventUnitOfWork`, `ApplyEventService`, `StarkEventConsumer` | Credenciais do Aurora, `closingOffsetDays` |
| `apps/closing-job` | `InvoiceClosingUnitOfWork`, `InvoiceClosingService`, `Clock` | Credenciais do Aurora, `closingOffsetDays` |
| `apps/simulator` | `packages/simulation`, `sendSimulated` | Chave privada de teste (Secrets Manager), URL do webhook |

`closingOffsetDays` é lido de configuração (SSM ou variável de ambiente não secreta), com padrão 7 (US-4.2, critério 5).

## 8. Testabilidade

- `ApplyEventService` roda com `ApplyEventUnitOfWork` em memória, sem SQS, sem Lambda e sem banco. Isso permite os testes de idempotência, comutatividade e de modelo stateful (PBT).
- `splitInstallments`, `allocateReversal` e `CycleCalculator` são funções puras para testes de propriedade.
- Os repositórios e queries são testados com Testcontainers (PostgreSQL) e o mesmo schema Drizzle.
