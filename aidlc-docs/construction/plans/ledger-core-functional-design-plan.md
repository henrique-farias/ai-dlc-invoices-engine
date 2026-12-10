# Plano do Functional Design: U3 `ledger-core`

Unidade: módulos `ledger` e `invoices` (alocação, total e leitura) em `packages/domain/src/`. O fechamento (`InvoiceClosingService`) fica na U5.

Histórias primárias: US-2.1 a US-2.7, US-3.1 a US-3.3, US-4.1, US-4.3 a US-4.7 (16 histórias). Fornece `PendingEventQueryService` (US-3.4), `InvoiceQueryService` e `LedgerQueryService` (US-6.3, US-6.4) para a U6, `InvoiceRepository` e `InvoiceTotalsPort` para a U5 e `starkEventSchema` para a U4 e a U8.

Profundidade: abrangente (`unit-of-work.md`). Esta unidade resolve IA-01, IA-03, IA-04, IA-05, IA-07, NP-01, NP-02, os valores finais de `EntryStatus` e a aplicação da regra CY-08 da U2.

Fontes lidas: `unit-of-work.md`, `unit-of-work-story-map.md`, `unit-of-work-dependency.md`, `component-methods.md` (seções 4 e 5), `services.md` (seções 2, 4 e 6), `requirements.md` (RF-10 a RF-39, seções 7, 8 e 10), `stories.md` (E2, E3, E4), `test-scenarios.md` (S09 a S38, NP-01 a NP-04), `tech-env.md` (webhook, regras por `log.type`, exemplos 2 e 3), `domain-base/functional-design/` e `domain-base/code/code-summary.md`.

## 1. Contexto da unidade

| Módulo | O que entra no desenho | Fora do desenho |
|---|---|---|
| `ledger` | `starkEventSchema`, `parseStarkEvent`, `ApplyEventService` e os quatro handlers, `PendingEventResolver`, `splitInstallments`, `allocateReversal`, `LedgerEntry`, `EntryStatus`, `ProcessedEventStore`, `PendingEventStore`, `LedgerTotalsAdapter`, `LedgerQueryService`, `PendingEventQueryService`, tabelas `ledger_entries`, `processed_events` e `pending_events` | `StarkEventConsumer` e ordenação do lote (U4). Padrão de bloqueio de linha (NFR Design da U3) |
| `invoices` | `Invoice`, `InvoiceStatus`, `InvoiceAllocator` (`allocateDebits`, `allocateCredit`), `InvoiceRepository` (sem `markClosed`), `InvoiceTotalsPort`, `InvoiceQueryService`, regra do total, implementação de `CustomerInvoicesPort` da U2, tabela `invoices` (com `closedTotalCents`) | `InvoiceClosingService`, `markClosed` e o job (U5) |

Premissas que este plano já adota (podem ser contestadas na revisão):

1. A chave de idempotência é `provider` + `log.id`, com `UNIQUE` em `processed_events` (RF-10). Todo evento válido, com ou sem efeito no ledger, registra o `log.id` nessa tabela, na mesma transação dos efeitos.
2. Um evento é aplicado em uma única transação (`ApplyEventUnitOfWork`). Qualquer erro desfaz tudo, inclusive o registro do `log.id`.
3. Uma fatura só está fechada quando o job da U5 a fechou (`status = closed`). Passar da data de fechamento sem o job ter rodado não fecha a fatura.
4. Fatura existe por cliente e por vencimento (`UNIQUE (customer_id, due_date)`). As datas gravadas na fatura (início, fechamento, vencimento) prevalecem sobre o cálculo atual do `CycleCalculator` (CY-08 da U2).
5. O total de uma fatura aberta é calculado na leitura pela soma dos lançamentos. O total de uma fatura fechada é o valor gravado pelo job (`closedTotalCents`).
6. Lançamentos nunca são apagados nem têm o valor alterado. Só o `status` muda (RF-22, RF-23).
7. Nenhuma tabela guarda `holderName` ou o payload completo (RF-15). O lançamento e o pendente guardam `cardId` e `cardEnding`.
8. Funções puras (`splitInstallments`, `allocateReversal`, a regra do total) lançam `RangeError` para entrada inválida (RNF-TST-07).

## 2. Checklist de execução

- [x] Passo 1: analisar o contexto da unidade (definição, histórias, dependências, artefatos da U2)
- [x] Passo 2: criar este plano com as perguntas
- [x] Passo 3: coletar as respostas e verificar ambiguidades (respostas Q1 a Q20 recebidas; Follow-ups 1 a 5 em `ledger-core-functional-design-clarification-questions.md`, aguardando)
- [x] Passo 4: gerar `domain-entities.md` (`StarkEvent`, `LedgerEntry`, `EntryKind`, `EntryStatus`, `PendingEvent`, `ProcessedEvent`, `Invoice`, `InvoiceView`, `LedgerEntryView`, `PendingReversalView`, valores novos de `CycleRule`, portas, tabelas `invoices`, `ledger_entries`, `processed_events` e `pending_events`)
- [x] Passo 5: gerar `business-rules.md` (validação do evento, idempotência, regras por `log.type`, parcelas, estornos, pendências, alocação em fatura, total, status, consultas, erros)
- [x] Passo 6: gerar `business-logic-model.md` (algoritmos de `applyEvent`, dos handlers, de `resolveForPurchase`, `splitInstallments`, `allocateReversal`, `allocateDebits`, `allocateCredit`, `sumByInvoiceIds` e das consultas paginadas, com diagramas)
- [x] Passo 7: incluir a seção "Propriedades testáveis" (PBT-01) por componente
- [x] Passo 8: rastrear US-2.1 a US-4.7 (critérios da U3) e S09 a S38 às regras, e marcar os cenários antes bloqueados (S19, S24, S27, S38 #3) como resolvidos
- [x] Passo 9: validar o conteúdo (Mermaid e texto alternativo) e apresentar para aprovação

## 3. Perguntas

Preencha a letra depois de cada `[Answer]:`. Se nenhuma opção servir, use a última e descreva.

### Evento Stark

## Question 1
IA-01: qual formato e intervalo de `installmentCount` o schema aceita? A documentação da Stark cita o campo, mas os exemplos não o mostram.

A) Inteiro (tipo `number` no JSON), de 1 a 24. Ausente vira 1. Zero, negativo, fração, texto ou acima de 24 tornam o evento inválido (DLQ)

B) Inteiro de 1 a 12, com as mesmas regras de A

C) Inteiro maior ou igual a 1, sem teto. Também aceita texto numérico (`"3"`), convertido para inteiro

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 2
Como validar os campos de `purchase` além dos usados no cálculo? O exemplo do `tech-env.md` usa `passthrough` e não valida `cardEnding`, `created` nem `status`.

A) Validar como obrigatórios os campos que o motor grava ou usa: `id`, `endToEndId`, `cardId`, `cardEnding` (4 dígitos), `issuerAmount` (inteiro), `installmentCount`, `created` (instante ISO 8601). Campos extras são aceitos e descartados na leitura (não são persistidos). Falta de um obrigatório torna o evento inválido

B) Como A, mas `cardEnding` é texto livre de 1 a 8 caracteres (o formato não está documentado)

C) Validar só o que o exemplo do `tech-env.md` valida. Os demais campos são opcionais, e o lançamento grava vazio quando faltarem

D) Other (please describe after [Answer]: tag below)

[Answer]: A

### Ligação entre eventos da mesma compra

## Question 3
Qual campo liga um estorno, um `canceled` ou um `confirmed` à compra? O cenário S15 assume que cada autorização incremental tem `purchase.id` próprio, com o mesmo `endToEndId`.

A) `purchase.id`. Cada autorização incremental é uma compra separada para estornos e status. `endToEndId` é só gravado no lançamento (RF-12)

B) `endToEndId`. Estornos e status valem para todas as autorizações incrementais da mesma transação, tratadas como uma única compra

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 4
O que fazer com um segundo `approved` para o mesmo `purchase.id`, com `log.id` diferente (não é reentrega)?

A) Rejeitar como evento inválido (`InvalidEventError`, DLQ). Uma compra tem um único `approved`. Autorizações incrementais chegam com `purchase.id` próprio (depende de Q3 = A)

B) Registrar como processado e ignorar, sem lançamento novo. O primeiro `approved` vale

C) Criar novos débitos, somando ao valor da compra para os estornos futuros

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 5
O evento de estorno ou de status traz `cardId`. O que fazer se ele for diferente do `cardId` da compra já registrada?

A) Rejeitar como evento inválido (DLQ). O cliente do estorno precisa ser o mesmo da compra

B) Aceitar e usar o cliente e o cartão da compra registrada. O `cardId` do evento só é usado para achar o cliente quando a compra ainda não existe

C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Estornos (IA-03)

## Question 6
IA-03: o que `issuerAmount` representa em um evento `reversed` ou `voided`?

A) O valor deste estorno (incremento). Dois estornos de 5000 somam 10000 de crédito

B) O valor que resta da compra depois do estorno. O crédito é a diferença entre o restante anterior e o novo

C) Em `reversed`, o valor deste estorno, como em A. Em `voided`, o valor é ignorado e o crédito é tudo o que ainda resta da compra

D) Other (please describe after [Answer]: tag below)

[Answer]: C

## Question 7
IA-03: como tratar um estorno de valor 0 (US-2.4 #4, S19)?

A) Registrar como processado, sem lançamento (resultado `ignored`). Sem compra, também não vira pendente

B) Rejeitar como evento inválido (DLQ)

C) Criar um lançamento de crédito de 0, para deixar o evento visível na fatura

D) Other (please describe after [Answer]: tag below)

[Answer]: D - Se o evento retornar issuerAmount igual à 0, o estorno é total, se o issuerAmount for igual ao valor original da compra, então resposta A: Registrar como processado, sem lançamento (resultado `ignored`).

## Question 8
IA-03 e RF-25: como tratar `issuerAmount` negativo (crédito do lojista, US-2.7)?

A) Em `approved`: vira um lançamento de **crédito** do valor absoluto, alocado como uma compra (ciclo da captura, sem parcelas: `installmentCount` maior que 1 torna o evento inválido). Em `reversed` e `voided`: evento inválido (DLQ). A compra negativa não aceita estorno (estorno dela é inválido)

B) Em `approved`: lançamento de débito com valor negativo, parcelado como qualquer compra (a divisão de centavos usa o valor absoluto e o sinal é aplicado depois). Estornos dessa compra usam os valores absolutos. Em `reversed` e `voided`: evento inválido

C) Aceitar na validação (US-2.7 #1) e registrar como processado sem lançamento, em qualquer `log.type`

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 9
Um estorno pendente é aplicado quando o `approved` chega (RF-27). O que acontece se ele for maior que o restante da compra (RF-36)? Lançar `InvalidReversalError` desfaria também o `approved` e mandaria a compra para a DLQ.

A) O `approved` é aplicado. O pendente inválido sai da lista de pendentes, fica marcado como rejeitado (com o motivo) e é registrado no log com `errorName`. Nenhum crédito é criado para ele. Os demais pendentes seguem

B) Desfazer tudo: o `approved` vai para a DLQ junto com o pendente

C) O `approved` é aplicado e o pendente inválido continua na lista de pendentes, sem crédito

D) Other (please describe after [Answer]: tag below)

[Answer]: A

### Status (IA-04, NP-01, `EntryStatus`)

## Question 10
NP-01: um lançamento que passou a `canceled` ainda conta no total da fatura? O `tech-env.md` diz que `canceled` "só altera o status, sem crédito novo".

A) Sim. O total soma débitos e créditos de qualquer status. Se o emissor devolver o dinheiro, ele manda `reversed` ou `voided`

B) Não. Débitos `canceled` saem do total. Se a fatura do débito já fechou, o total gravado não muda (como no estorno, fatura fechada é estável)

C) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 11
Quais valores de `EntryStatus` e quais transições valem? Hoje o desenho tem `approved`, `confirmed` e `canceled`.

A) Débitos: `approved` ao criar, `confirmed` e `canceled` pelos eventos. O status final é o do evento de status com maior `log.created` (desempate por `log.id`), em qualquer ordem de chegada. Assim o resultado é comutativo. Créditos nascem com status `approved` e não mudam

B) Débitos como em A, mas `canceled` é final: um `confirmed` depois de `canceled` não muda nada, em qualquer ordem. Créditos como em A

C) Débitos como em A. Créditos ganham status próprio (`reversed` ou `voided`, conforme o evento) e não mudam

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 12
IA-04: o que fazer com `canceled` e `confirmed` que chegam antes do `approved` (US-3.3, S27)?

A) Guardar como pendente, no mesmo mecanismo dos estornos (RF-29). Quando o `approved` chega, os pendentes da compra são aplicados em ordem de `log.created`. A lista de pendentes da analista (US-3.4) mostra só estornos

B) Como A, mas a lista da analista mostra todos os pendentes, com o tipo do evento (a rota pode trocar de nome)

C) Registrar como processado e ignorar. O `approved` que chegar depois nasce com status `approved`

D) Other (please describe after [Answer]: tag below)

[Answer]: B

### Eventos sem lançamento (IA-07)

## Question 13
IA-07: `denied` e `updated` com `cardId` sem cliente cadastrado vão para a DLQ (RF-06) ou são aceitos?

A) Aceitos: registrados como processados e ignorados, sem consultar o cliente. Só eventos que geram efeito (`approved`, estornos, status) exigem cliente

B) DLQ, como qualquer evento de cartão desconhecido

C) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 14
O que `processed_events` guarda de cada evento?

A) `provider`, `log_id`, `log_type`, `purchase_id`, `outcome` (`applied`, `ignored`, `pending`) e `processed_at`. Sem prazo de retenção. Serve para idempotência e investigação

B) Só `provider`, `log_id` e `processed_at` (o mínimo para a idempotência)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Faturas e alocação

## Question 15
NP-02: qual é a "fatura aberta atual" que recebe o crédito quando a fatura da parcela já fechou (RF-35, US-4.5 #2)?

A) A fatura do ciclo que contém a data do evento (`log.created` convertido para `America/Sao_Paulo`). Se ela também estiver fechada, avança ciclo a ciclo até achar uma aberta, criando-a se não existir. Não depende do relógio, e os cenários S36 e S37 ficam reproduzíveis

B) Como A, mas pela data de processamento (`Clock.today()`), não pela data do evento

C) A fatura aberta mais antiga do cliente. Se não houver nenhuma, a do ciclo da data do evento

D) Other (please describe after [Answer]: tag below)

[Answer]: C

## Question 16
RF-38: em uma compra parcelada que chega atrasada, a fatura da parcela 1 já fechou. O que acontece com as parcelas seguintes?

A) Cada parcela é alocada separadamente: a parcela que cai em fatura fechada vai para a próxima fatura aberta, e as demais ficam no ciclo previsto. Duas parcelas podem cair na mesma fatura

B) O cronograma inteiro é deslocado: a parcela 1 vai para a primeira fatura aberta, e a parcela N para a N-ésima fatura depois dela. Cada parcela fica em uma fatura diferente

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 17
Os valores de `CycleRule` da U2 (`regular`, `late-arrival-shift`, `closed-invoice-credit`) bastam para a U3?

A) Sim. O crédito de estorno na fatura da parcela usa `regular`. O crédito do lojista (valor negativo) usa a mesma regra de uma compra (`regular` ou `late-arrival-shift`)

B) Acrescentar `installment-shift` para as parcelas deslocadas por Q16 = B, separado de `late-arrival-shift` (que fica para a parcela que caiu em fatura fechada)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Total da fatura (IA-05)

## Question 18
IA-05: como tratar o total negativo de uma fatura (créditos maiores que débitos, US-4.7 #3)?

A) O total pode ser negativo e é mostrado assim (saldo a favor do cliente). Não é levado para a fatura seguinte (RF-37). O fechamento grava o valor negativo

B) O total é limitado a 0 na leitura e no fechamento. A diferença não aparece em lugar nenhum

C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Consultas

## Question 19
Em que ordem as consultas devolvem os itens (a ordem define o cursor)?

A) Faturas de um cliente: vencimento decrescente (a mais recente primeiro). Lançamentos de uma fatura: data de captura crescente, depois `purchaseId`, número da parcela e `id`. Pendentes: `log.created` crescente (o mais antigo primeiro), depois `log.id`

B) Faturas: vencimento crescente. Lançamentos e pendentes como em A

C) Tudo pelo `id` (UUID v7, ordem de criação), como em `listCustomers`

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 20
Quais campos a lista de pendentes (`PendingReversalView`) mostra, além de `purchase.id`, `cardEnding`, valor e data do evento (US-3.4 #1)?

A) Também o tipo (`reversed` ou `voided`), o `logId` e o cliente (`customerId`) quando o `cardId` tem dono. Pendente de cartão sem cliente é aceito

B) Os mesmos de A, mas o pendente exige cliente cadastrado: estorno sem compra e com cartão desconhecido vai para a DLQ (RF-06)

C) Só os quatro campos do critério e o `logId`

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## 4. Propriedades testáveis previstas (PBT-01)

Lista inicial, a confirmar nos artefatos depois das respostas.

| Componente | Categoria | Propriedade |
|---|---|---|
| `splitInstallments` | Invariante | A soma das parcelas é igual ao total, todas são inteiras, e só a primeira pode diferir, por menos que `count` centavos (S33) |
| `allocateReversal` | Invariante | A soma dos créditos é igual ao estorno, nenhum crédito passa do restante da sua parcela, e uma parcela só recebe crédito se todas as seguintes foram zeradas (S34) |
| `allocateReversal` | Oracle | Resultado igual ao de uma implementação ingênua, centavo a centavo, da última parcela para a primeira |
| `starkEventSchema` | Round-trip | Para todo evento gerado, `parseStarkEvent(JSON.stringify(e))` devolve `e` |
| `starkEventSchema` | Invariante | Todo evento com campo obrigatório ausente ou fora do formato lança `InvalidEventError` e nunca outro erro |
| `applyEvent` | Idempotência | Aplicar o mesmo evento duas vezes deixa o mesmo estado e devolve `duplicate` na segunda (S13, S20 a S23) |
| `applyEvent` | Comutatividade | Para uma compra e seus estornos e eventos de status, qualquer ordem de chegada produz o mesmo ledger final, os mesmos totais e a mesma lista de pendentes (S09, S10, S25, S26, S27), enquanto nenhuma fatura envolvida fecha no meio |
| `allocateDebits` | Invariante | Toda parcela fica em fatura aberta do cliente, e a fatura sem regra de deslocamento cobre a data de captura (S29, S30, S31) |
| Total da fatura | Invariante | O total de uma fatura aberta é igual à soma dos débitos menos os créditos dos seus lançamentos, sem depender de outras faturas (S38) |
| Ledger e faturas | Stateful (modelo) | Sequências aleatórias de eventos (compras, parcelas, estornos, status, reentregas, fechamentos simulados) comparadas com um modelo em memória simples (S15, S35, S36, S38) |
| Faturas fechadas | Invariante | Nenhum evento aplicado depois do fechamento muda o total gravado nem os lançamentos de uma fatura fechada (US-4.5 #3, US-4.6) |
| Consultas paginadas | Invariante | Percorrer todas as páginas devolve cada item uma única vez, na ordem definida, para todo `limit` válido (S28, S45) |
