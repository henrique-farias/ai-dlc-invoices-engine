# Regras de negócio: U3 `ledger-core`

Tipos em `domain-entities.md`. Algoritmos em `business-logic-model.md`. Cada regra cita a origem: requisito, história, item em aberto, resposta do plano (`Q`) e dos esclarecimentos (`F`). Regras da U2 usam os prefixos `SH`, `CU` e `CY`.

## 1. Evento (`starkEventSchema`)

| ID | Regra | Erro | Origem |
|---|---|---|---|
| EV-01 | `parseStarkEvent` faz `JSON.parse` e valida o envelope. Corpo que não é JSON, ou fora do schema, lança `InvalidEventError`. Nenhum outro tipo de erro escapa. A mensagem traz o caminho do campo e a regra, nunca o valor | `InvalidEventError` | RF-04, SH-12 |
| EV-02 | Campos obrigatórios: `event.id`, `event.subscription` igual a `issuing-purchase`, `log.id`, `log.type` (um dos sete), `log.created`, `purchase.id`, `purchase.endToEndId`, `purchase.cardId`, `purchase.cardEnding`, `purchase.issuerAmount`, `purchase.created`. Textos não vazios. Campos extras (`holderName`, `merchantAmount`, `status`, `errors`) são descartados na leitura e nunca persistidos | `InvalidEventError` | Q2 = A, RF-15 |
| EV-03 | `cardEnding` tem exatamente 4 dígitos | `InvalidEventError` | Q2 = A |
| EV-04 | `log.created` e `purchase.created` são instantes ISO 8601 aceitos pela regra CY-05 da U2 (sem fuso conta como UTC). O schema usa o mesmo leitor de `toCaptureDate`, para que a captura nunca falhe depois da validação | `InvalidEventError` | Q2 = A, CY-05 |
| EV-05 | `installmentCount` é inteiro de 1 a 24 (número JSON, sem texto). Ausente vira 1. 0, negativo, fração, texto ou acima de 24 tornam o evento inválido (DLQ) | `InvalidEventError` | IA-01, Q1 = A, US-4.3 #4 e #5 |
| EV-06 | `issuerAmount` é inteiro seguro (SH-01). Pode ser negativo só em `approved`, e então `installmentCount` precisa ser 1. Em `reversed` e `voided`, negativo é inválido. Nos demais `log.type`, o sinal não é verificado | `InvalidEventError` | RF-25, Q8 = A, US-2.7 #1 |
| EV-07 | O schema usa `issuerAmount`. `merchantAmount` é descartado e nunca usado | n/a | RF-13, US-2.1 #3 |
| EV-08 | Round-trip: `parseStarkEvent(JSON.stringify(e))` devolve `e` para todo `e` que o próprio schema produz (campos extras já removidos, `installmentCount` já preenchido) | n/a | PBT-02, US-1.2 |

## 2. Idempotência e processamento

| ID | Regra | Erro | Origem |
|---|---|---|---|
| ID-01 | O primeiro passo de `applyEvent` insere `(provider, log.id)` em `processed_events`. `provider` é `stark`. `UNIQUE` no banco decide a corrida entre entregas simultâneas | n/a | RF-10, US-2.2 #3 |
| ID-02 | Chave já existente devolve `duplicate`, sem nenhum outro efeito. A entrega termina com sucesso, sem DLQ | n/a | RF-11, US-2.2 #1 |
| ID-03 | Eventos com o mesmo `endToEndId` e `log.id` diferentes são independentes. `endToEndId` só é gravado | n/a | RF-12, US-2.2 #2, US-2.3 |
| ID-04 | Um evento é aplicado em uma única transação. Qualquer erro desfaz tudo, inclusive o registro de ID-01. A entrega seguinte começa do zero | n/a | `services.md` 2.5 |
| ID-05 | `processed_events.outcome` recebe `applied`, `ignored` ou `pending` ao fim do processamento (`setOutcome`, mesma transação). O valor é o resultado da primeira entrega e não muda depois, nem quando um pendente é aplicado | n/a | Q14 = A |
| ID-06 | `processed_events` não tem prazo de retenção. Guarda `log_type`, `purchase_id` e `processed_at` para investigação. Nenhum dado pessoal | n/a | Q14 = A, RF-15 |
| ID-07 | Ordem dos passos: registrar o `log.id`, buscar o cliente do `cardId`, despachar por `log.type`, gravar o outcome | n/a | Q13 = B |
| ID-08 | A busca do cliente vale para todo `log.type`, inclusive `denied` e `updated`. Cartão sem cliente lança `UnknownCardError`, desfaz a transação e o item vai para a DLQ | `UnknownCardError` | RF-06, IA-07, Q13 = B |
| ID-09 | `denied` e `updated` terminam com `ignored` e deixam só o registro de ID-01. O `log.id` fica registrado como processado | n/a | RF-24, US-2.6 |

## 3. Parcelas (`splitInstallments`)

| ID | Regra | Erro | Origem |
|---|---|---|---|
| IN-01 | `splitInstallments(total, count)`: `total` é inteiro seguro maior ou igual a 0. `count` é inteiro maior ou igual a 1. O teto de 24 é do schema (EV-05) | `RangeError` | RNF-TST-07 |
| IN-02 | Resultado: `base = floor(total / count)`, `resto = total - base * count`. A parcela 1 vale `base + resto`, e as demais valem `base`. Exemplo: 10000 em 3 vale 3334, 3333 e 3333 | n/a | RF-33, US-4.3 #1 |
| IN-03 | A soma das parcelas é igual ao total. Todas são inteiras e maiores ou iguais a 0. Só a primeira pode diferir das outras, e por menos de `count` centavos | n/a | `requirements.md` seção 8 |
| IN-04 | `count` igual a 1 devolve `[total]`. Total 0 devolve parcelas todas 0 (compra de valor 0 é aceita e gera lançamentos de 0) | n/a | Premissa U3-A |

## 4. `approved`

| ID | Regra | Erro | Origem |
|---|---|---|---|
| AP-01 | A data de captura é `toCaptureDate(purchase.created)` (CY-04). O valor usado é `issuerAmount` | n/a | RF-13, RF-32 |
| AP-02 | Uma compra (`purchase.id`) tem um único `approved`. Se já existir lançamento de `origin = approved` para o `purchase.id` com outro `log.id`, o evento é inválido. `UNIQUE (purchase_id, installment_number) WHERE origin = 'approved'` é a garantia no banco | `InvalidEventError` | Q4 = A |
| AP-03 | Autorização incremental chega com `purchase.id` próprio e o mesmo `endToEndId`. Cada uma é uma compra separada para estorno e status | n/a | Q3 = A, RF-12, US-2.3 |
| AP-04 | `issuerAmount` maior ou igual a 0: um débito por parcela (IN-02), parcela `i` de `installmentCount`, `origin = approved`, status `approved`. Todos guardam a data de captura original | n/a | RF-20, RF-33, US-4.3 #3 |
| AP-05 | `issuerAmount` negativo: um único lançamento de `kind = credit`, `origin = approved`, valor igual ao valor absoluto, parcela 1 de 1, status `approved`. É alocado como uma compra de uma parcela (AL-05) | n/a | RF-25, Q8 = A, IA-03 |
| AP-06 | Cada lançamento grava `log.id`, `purchase.id`, `endToEndId`, `cardId`, `cardEnding`, cliente, fatura, tipo, valor, parcela, captura, status e regra de ciclo. Não grava `holderName` nem o payload | n/a | RF-14, RF-15, US-2.1 #2 e #4 |
| AP-07 | Depois de gravar os lançamentos, o `approved` aplica os pendentes da compra (PD-05) na mesma transação | n/a | RF-27, US-3.2 |
| AP-08 | Resultado `applied` com `entriesCreated` igual ao número de lançamentos criados, contando os criados pelos pendentes | n/a | `component-methods.md` |

## 5. Estornos (`reversed` e `voided`)

| ID | Regra | Erro | Origem |
|---|---|---|---|
| RV-01 | Valor restante de uma parcela: valor do débito menos a soma dos créditos de estorno (`origin = reversal`) daquela parcela. Valor restante da compra: soma dos restantes das parcelas | n/a | RF-34, RF-36 |
| RV-02 | `voided` estorna tudo o que resta da compra. O `issuerAmount` do evento é ignorado (só informação). Restante 0: resultado `ignored`, sem lançamento | n/a | IA-03, Q6 = C, F4 = A |
| RV-03 | `reversed`: `issuerAmount` é o valor que **resta** da compra depois do estorno. Crédito = restante anterior menos `issuerAmount` | n/a | IA-03, Q7 = D, F1 = A |
| RV-04 | `reversed` com `issuerAmount` 0 estorna tudo o que resta. `issuerAmount` igual ao restante anterior dá crédito 0: resultado `ignored`, sem lançamento. `issuerAmount` maior que o restante anterior é inválido | `InvalidReversalError` | Q7 = D, F1 = A, RF-36, US-2.4 #3 |
| RV-05 | Crédito calculado maior que 0: `allocateReversal(restantes, crédito)` distribui da última parcela para a primeira (RV-06). Gera um lançamento de crédito por parcela com valor maior que 0, `origin = reversal`, status `approved`, mesmo `installmentNumber` e `installmentTotal` do débito e a data de captura original | n/a | RF-21, RF-34, RF-35 |
| RV-06 | `allocateReversal(remaining, credit)`: percorre da última parcela para a primeira, e cada uma recebe `min(restante, o que falta)`. `RangeError` se `credit` for negativo ou maior que a soma de `remaining`, ou se algum restante for negativo. Soma dos créditos igual a `credit`. Nenhum crédito passa do restante da parcela. Uma parcela só recebe crédito quando todas as seguintes foram zeradas. Exemplo: parcelas 3334, 3333 e 3333 com estorno de 4000 dão 0, 667 e 3333 | `RangeError` | RF-34, US-4.4 |
| RV-07 | O estorno exige compra registrada. A compra existe quando há lançamento de `origin = approved` com o `purchase.id` | n/a | RF-26 |
| RV-08 | `cardId` do evento diferente do `cardId` da compra: evento inválido | `InvalidEventError` | Q5 = A |
| RV-09 | Compra de `origin = approved` e `kind = credit` (crédito do lojista) não aceita estorno | `InvalidReversalError` | Q8 = A |
| RV-10 | Compra com status `canceled`: o estorno é registrado como processado, sem crédito. Resultado `ignored` | n/a | F2 = A |
| RV-11 | Estorno de valor maior que o restante rejeita o evento, nenhum crédito é criado e a mensagem segue para a DLQ | `InvalidReversalError` | RF-36, US-2.4 #3 |

## 6. Status (`canceled` e `confirmed`)

| ID | Regra | Erro | Origem |
|---|---|---|---|
| ST-01 | `EntryStatus` tem três valores: `approved` (nasce assim), `confirmed` e `canceled` | n/a | Q11 = B |
| ST-02 | `canceled` é final. Ele vale em qualquer ordem de chegada: `confirmed` depois de `canceled` não muda nada, e `canceled` depois de `confirmed` muda para `canceled`. Status derivado de uma compra: `canceled` se algum `canceled` foi aplicado, senão `confirmed` se algum `confirmed` foi aplicado, senão `approved` | n/a | Q11 = B, IA-04 |
| ST-03 | `canceled` muda para `canceled` o status de **todos** os lançamentos da compra: os de `origin = approved` (débitos ou crédito do lojista) e os créditos de estorno. Não cria lançamento | n/a | RF-22, Q10 = B, F2 = A, F3 = A |
| ST-04 | `confirmed` muda para `confirmed` só os lançamentos de `origin = approved` que ainda estão `approved`. Créditos de estorno não mudam. Não cria lançamento. Compra `canceled` ou já `confirmed`: resultado `ignored` | n/a | RF-23, Q11 = B |
| ST-05 | Resultado `applied` se algum lançamento mudou de status. `ignored` se nenhum mudou | n/a | US-2.5 #3 |
| ST-06 | `cardId` do evento diferente do `cardId` da compra: evento inválido | `InvalidEventError` | Q5 = A |
| ST-07 | Sem compra registrada: o evento vira pendente (PD-01) | n/a | IA-04, Q12 = B, RF-29 |
| ST-08 | O lançamento de uma fatura **fechada** muda de status, mas o total gravado da fatura não muda (TT-02). A lista da fatura fechada pode mostrar um lançamento `canceled` cujo valor continua dentro do total gravado | n/a | Q10 = B |

## 7. Pendentes

| ID | Regra | Erro | Origem |
|---|---|---|---|
| PD-01 | Estorno (`reversed`, `voided`) ou status (`canceled`, `confirmed`) sem compra registrada fica em `pending_events` com `state = pending`, sem criar lançamento. Resultado `pending`. Não há prazo de expiração | n/a | RF-26, RF-29, US-3.1, US-3.3, IA-04 |
| PD-02 | O pendente exige cliente cadastrado para o `cardId` (ID-08). Grava `customerId` | `UnknownCardError` | Q20 = B, RF-06 |
| PD-03 | Entrega repetida do mesmo pendente continua um único pendente (ID-02 e a PK `(provider, log_id)`) | n/a | US-3.1 #3 |
| PD-04 | Os pendentes valem para estornos e para status, e a lista da analista mostra todos, com o tipo de cada um | n/a | Q12 = B, F5 = A |
| PD-05 | Quando o `approved` chega, `resolveForPurchase` lê os pendentes `pending` da compra, ordenados por `log.created` e `log.id`, e aplica cada um com a mesma lógica de um evento novo (seções 5 e 6), na mesma transação do `approved` | n/a | RF-27, US-3.2 |
| PD-06 | Cada pendente termina em um estado: `applied` (criou crédito ou mudou status), `ignored` (RV-02, RV-04, RV-10 ou ST-05 sem mudança) ou `rejected` (PD-07). Ele sai da lista da analista. A linha continua na tabela com `resolved_at` | n/a | US-3.2 #1 |
| PD-07 | Pendente que seria inválido na aplicação não desfaz o `approved` nem os outros pendentes. Ele vira `rejected`, com motivo `reversal-exceeds-remaining` (RV-11), `card-mismatch` (RV-08, ST-06) ou `merchant-credit-not-reversible` (RV-09). Nenhum crédito é criado para ele, e o log registra `errorName`, `logId` e `purchaseId` | n/a | Q9 = A |
| PD-08 | Pendente de `canceled` ou `confirmed` depois do `approved`: ST-02 vale na ordem de `log.created`. O estado final da compra não depende da ordem | n/a | IA-04, US-3.3 #2 |
| PD-09 | A lista de pendentes mostra só `state = pending` | n/a | US-3.4 #2 |

## 8. Alocação em fatura

| ID | Regra | Erro | Origem |
|---|---|---|---|
| AL-01 | Existe no máximo uma fatura por cliente e vencimento (`UNIQUE (customer_id, due_date)`). A fatura é criada no primeiro lançamento do ciclo. Ciclo sem lançamento não gera fatura | n/a | RF-30, US-4.1 #5 e #6 |
| AL-02 | Fatura `closed` é a que o job da U5 fechou. Passar da data de fechamento sem o job ter rodado não fecha a fatura. Para a alocação, só `status` conta | n/a | Premissa 3 |
| AL-03 | Datas gravadas prevalecem (CY-08). Para achar o ciclo de uma data de captura: (1) se existe fatura do cliente com `start_date <= captura <= closing_date`, usa o ciclo gravado dela. (2) senão, `resolveCycle(captura, dueDay)`. Fatura nova usa `dueDate` e `closingDate` do calculador. O `startDate` é o maior entre o início do calculador e o dia seguinte ao maior fechamento gravado de uma fatura anterior do cliente. Resultado: as faturas de um cliente nunca se sobrepõem | n/a | CY-08, Q2 = A da U2 |
| AL-04 | Cada parcela é alocada sozinha (Q16 = A). A parcela `i` usa o vencimento de `advanceCycle(ciclo base, i - 1)`. Se a fatura desse vencimento existe e está aberta, ou não existe, ela é usada (e criada se não existir) com a regra `regular`. Se está fechada, avança ciclo a ciclo até uma fatura aberta ou inexistente e a regra é `late-arrival-shift`. Duas parcelas podem cair na mesma fatura | n/a | RF-33, RF-38, Q16 = A, US-4.6 |
| AL-05 | A alocação de uma compra de uma parcela (inclusive o crédito do lojista, AP-05) segue AL-04 com `i = 1` e usa `regular` ou `late-arrival-shift` | n/a | Q17 = A |
| AL-06 | Crédito de estorno com a fatura da parcela aberta: vai para ela, com a regra `regular` | n/a | RF-35, US-4.5 #1, Q17 = A |
| AL-07 | Crédito de estorno com a fatura da parcela fechada vai para a "fatura aberta atual" (AL-08) e usa a regra `closed-invoice-credit`. O lançamento mantém a data de captura original | n/a | RF-35, US-4.5 #2 |
| AL-08 | "Fatura aberta atual" é a fatura aberta de menor vencimento do cliente. Se o cliente não tem nenhuma aberta, é a fatura do ciclo da data do evento (`log.created` em `America/Sao_Paulo`, AL-03), avançando como em AL-04 até uma aberta ou inexistente, e criando-a se for preciso. Não depende do relógio do servidor | n/a | NP-02, Q15 = C |
| AL-09 | A alocação nunca altera lançamento nem total. Fatura fechada não recebe lançamento novo (AL-04 e AL-07) | n/a | US-4.5 #3, US-4.6 |
| AL-10 | `allocateInstallments` e `allocateCredit` rodam na transação do evento e leem a fatura com bloqueio de linha. O padrão de bloqueio e a corrida com o fechamento são do NFR Design | n/a | `services.md` 2.5 |
| AL-11 | `insertIfAbsent` usa `ON CONFLICT (customer_id, due_date) DO NOTHING` e relê a linha, para duas transações criarem a mesma fatura sem erro | n/a | RF-30 |
| AL-12 | `hasInvoices(customerId)` da U2 (`CustomerInvoicesPort`) é `InvoiceRepository.hasAnyForCustomer`. A corrida entre a troca do vencimento e a primeira fatura (CU-08) é do NFR Design | n/a | U2 CU-08 |

## 9. Total da fatura

| ID | Regra | Erro | Origem |
|---|---|---|---|
| TT-01 | Total de fatura aberta, calculado na leitura: soma dos lançamentos de `kind = debit` e status diferente de `canceled`, menos a soma dos de `kind = credit` e status diferente de `canceled`. Fatura sem lançamentos tem total 0. Não depende de outra fatura | n/a | RF-37, RF-39, US-4.7, Q10 = B |
| TT-02 | Total de fatura fechada: `closed_total_cents`, gravado pelo job com a regra TT-01 no instante do fechamento. Nenhum evento posterior o altera | n/a | US-4.5 #3, US-4.6 |
| TT-03 | O total pode ser negativo (saldo a favor). Ele é mostrado e gravado como é. Nunca é limitado a 0 e nunca é levado para a fatura seguinte | n/a | IA-05, Q18 = A, RF-37, US-4.7 #3 |
| TT-04 | `sumByInvoiceIds` consulta todas as faturas de uma página em uma só consulta, devolve 0 para fatura sem lançamento e soma em inteiros seguros (`bigint` no banco) | n/a | `services.md` 6 |
| TT-05 | `InvoiceTotalsPort` é a única fonte da regra TT-01. `InvoiceQueryService` (faturas abertas) e o `InvoiceClosingService` (U5) usam o mesmo adaptador | n/a | Q5 = A do Application Design |

## 10. Consultas

| ID | Regra | Erro | Origem |
|---|---|---|---|
| QR-01 | Faturas de um cliente: ordem de vencimento crescente (a mais antiga primeiro). Posição do cursor `{ dueDate }`, tipo `invoices`. Cliente sem fatura devolve página vazia, sem erro | `InvalidCursorError` | Q19 = B, US-6.3 |
| QR-02 | Lançamentos de uma fatura: ordem de `capture_date`, `purchase_id`, `installment_number` e `id`, todos crescentes. Posição `{ captureDate, purchaseId, installmentNumber, id }`, tipo `entries`. Mostram `canceled` com o status, e a analista vê por que o total não os soma | `InvalidCursorError` | Q19 = B, US-6.4 |
| QR-03 | Pendentes: só `state = pending`, ordem de `event_created_at` e `log_id` crescentes (o mais antigo primeiro). Posição `{ eventCreatedAt, logId }`, tipo `pending-events`. Filtro opcional por tipo | `InvalidCursorError` | Q19 = B, Q20 = B, US-3.4 |
| QR-04 | A visão do pendente mostra `logId`, `type`, `purchaseId`, `cardEnding`, `amountCents`, `eventCreatedAt` e `customerId`. Em `voided`, `amountCents` é só informação e o crédito real é o restante da compra | n/a | Q20 = B, F4 = A |
| QR-05 | Todas as consultas recebem `limit` já validado (SH-03) e rejeitam cursor malformado, de outra lista ou com chave faltando com `InvalidCursorError`. Percorrer todas as páginas devolve cada item uma vez | `InvalidCursorError` | SH-04, SH-05 |
| QR-06 | `getInvoice` com id que não tem formato de UUID devolve `null` sem consultar o banco | n/a | CU-15 |
| QR-07 | As consultas só leem. Nenhuma altera dado | n/a | US-6.1 #4 |

## 11. Erros e registro

| ID | Regra | Erro | Origem |
|---|---|---|---|
| ER-01 | Erros de domínio da U3: `UnknownCardError`, `InvalidReversalError` e `InvalidEventError`, já declarados na U2. Nenhuma mensagem traz valores de entrada | n/a | SH-12 |
| ER-02 | `applyEvent` registra com o `Logger` só `eventName`, `outcome`, `logId`, `purchaseId`, `entriesCreated` e `errorName`. Nunca `cardId`, `cardEnding`, `holderName` nem o corpo | n/a | RF-15, SH-07, US-1.2 #4 |
| ER-03 | Erro de banco ou transitório propaga como erro genérico. O consumidor da U4 o trata como falha do item, com retentativa | n/a | `services.md` 2.6 |

## 12. Premissas e pontos para as próximas etapas

| ID | Ponto | Etapa |
|---|---|---|
| U3-A | `approved` com `issuerAmount` 0 é aceito e gera lançamentos de valor 0 (IN-04). Se o emissor nunca enviar isso, a regra é inofensiva. Contestável na revisão | Esta etapa |
| U3-B | Lançamento `canceled` em fatura fechada continua dentro do total gravado (ST-08). A tela deve mostrar o status para a analista entender a diferença entre a soma visível e o total | U6 e U7 |
| U3-C | Padrão de bloqueio de linha: fatura (alocação e fechamento), cliente (CU-08) e a ordem de aquisição para evitar deadlock. Compra (`purchase.id`) também disputa a linha em duas entregas simultâneas de estornos diferentes da mesma compra | NFR Design |
| U3-D | A rota e a visão de pendentes mudam de `pending-reversals` para `pending-events` (F5 = A). O contrato da U6 e a tela da U7 usam o novo nome | U6, U7 |
| U3-E | Cenários S19, S24, S27 e S38 (#3) deixam de ser `todo`. S19 passa a provar RV-04 (`reversed` com 0 estorna o restante). Os valores esperados de S20 mudam por ST-03 e TT-01 | Code Generation, ajuste de `test-scenarios.md` |
| U3-G | `reversed` carrega o valor restante (RV-03), então estornos da mesma compra dependem da ordem entre si. Exemplo: restante 10000 e depois restante 5000 dão créditos 5000 e 5000. Na ordem inversa, o de 10000 estorna 5000 e o de 5000 vira inválido (RV-04). Os pendentes de uma compra são aplicados por `log.created`, o que cobre estornos que chegam antes do `approved`. Estornos que chegam depois do `approved` e fora da ordem de `log.created` não são reordenados. A propriedade de comutatividade vale com os estornos da mesma compra na ordem de `log.created` entre si. Os demais eventos podem chegar em qualquer ordem | Revisão desta etapa |
| U3-F | O índice parcial por `closing_date` para a U5 é decisão da U5 | U5 |

## 13. Rastreabilidade

### Itens em aberto resolvidos

| Item | Resolução |
|---|---|
| IA-01 | EV-05 |
| IA-03 | RV-02 a RV-04, AP-05, EV-06 |
| IA-04 | ST-02, ST-07, PD-01, PD-04, PD-08 |
| IA-05 | TT-03 |
| IA-07 | ID-07 a ID-09 |
| NP-01 | TT-01, ST-03 |
| NP-02 | AL-08 |
| Valores de `EntryStatus` | ST-01 |
| "Fatura aberta atual" | AL-08 |
| CY-08 da U2 | AL-03 |

### Critérios de aceite

| Critério | Regras |
|---|---|
| US-2.1 #1 a #4 | EV-02, EV-07, AP-01, AP-04, AP-06, ER-02 |
| US-2.1 #5 | ID-04, AP-08 (o prazo de 60 segundos é do NFR Requirements) |
| US-2.2 #1 a #3 | ID-01 a ID-03 |
| US-2.3 #1 e #2 | AP-03, ID-03, TT-01 |
| US-2.4 #1 a #3 | RV-02 a RV-05, RV-11 |
| US-2.4 #4 | RV-04 (`reversed` 0 estorna o restante) |
| US-2.5 #1 a #3 | ST-02 a ST-05, ID-02 |
| US-2.6 #1 a #3 | ID-07 a ID-09 |
| US-2.7 #1 e #2 | EV-06, AP-05, TT-01 |
| US-3.1 #1 a #3 | PD-01 a PD-03 |
| US-3.2 #1 a #3 | PD-05, PD-06, AP-07, ID-02 |
| US-3.3 #1 e #2 | PD-01, PD-04, PD-08, ST-07 |
| US-3.4 #1 a #3 (lado da U3) | QR-03, QR-04, QR-05, PD-09 |
| US-4.1 #1 a #6 | AP-01, AL-01, AL-03 |
| US-4.3 #1 a #5 | EV-05, IN-02, AL-04, AP-04 |
| US-4.4 #1 a #3 | RV-05, RV-06 |
| US-4.5 #1 a #3 | AL-06 a AL-09, TT-02 |
| US-4.6 #1 e #2 | AL-04, AL-09 |
| US-4.7 #1 a #3 | TT-01 a TT-03 |

### Cenários de `test-scenarios.md`

| Cenário | Regras |
|---|---|
| S09, S10 (ordem do lote, parte da U3) | RV-07, PD-01, PD-05 |
| S11 | AP-01, AP-04, AP-06, EV-07 |
| S13, S14 | ID-01, ID-02 |
| S15 | AP-03, TT-01 |
| S16, S17 | RV-02, RV-03, RV-05 |
| S18 | RV-04, RV-11 |
| S19 | RV-04 |
| S20, S21 | ST-02 a ST-05, TT-01 |
| S22, S23 | ID-09 |
| S24 | EV-06, AP-05 |
| S25, S26 | PD-01 a PD-06 |
| S27 | PD-01, PD-08 |
| S28 | QR-03, PD-09 |
| S29, S30, S31 | AP-01, AL-01, AL-03 |
| S33 | EV-05, IN-02, AL-04 |
| S34 | RV-05, RV-06 |
| S35, S36 | AL-06 a AL-08 |
| S37 | AL-04 |
| S38 | TT-01, TT-03 |
| S07 | ID-08 |
