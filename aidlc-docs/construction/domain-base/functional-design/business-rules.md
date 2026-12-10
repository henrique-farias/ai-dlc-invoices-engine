# Regras de negócio: U2 `domain-base`

Tipos em `domain-entities.md`. Algoritmos em `business-logic-model.md`. Cada regra cita a origem: requisito, história ou resposta do plano (`Q`) e dos esclarecimentos (`F`).

## 1. `shared`

| ID | Regra | Erro | Origem |
|---|---|---|---|
| SH-01 | `Cents` é um inteiro seguro (`Number.isSafeInteger`). Pode ser negativo ou zero. `NaN`, `Infinity`, fração e texto são recusados | `RangeError` | RF-13, RF-25, RNF-MNT-02 |
| SH-02 | `IsoDate` tem o formato `YYYY-MM-DD` e é uma data que existe no calendário gregoriano (recusa `2027-02-29` e `2027-13-01`), com ano de 1970 a 9999 | `RangeError` | RNF-MNT-02 |
| SH-03 | `PageRequest.limit` é inteiro maior ou igual a 1. O padrão e o teto são da U6. `cursor` ausente começa do início | `RangeError` | Premissa 4 |
| SH-04 | Cursor: base64url sem preenchimento de `{"k": kind, "p": position}`. `position` só tem valores `string` ou `number` finito, com pelo menos uma chave. O cursor tem no máximo 512 caracteres | `InvalidCursorError` | Q9 = A |
| SH-05 | `decodeCursor` recusa, com o mesmo erro: texto que não é base64url, JSON inválido, `k` diferente do esperado, `p` ausente ou com valor de outro tipo e cursor acima do tamanho. Cada `QueryService` confere as chaves da sua posição e também lança `InvalidCursorError` se faltar alguma. Nenhum outro tipo de erro escapa | `InvalidCursorError` | Q9 = A |
| SH-06 | O cursor não é assinado. Um cursor montado à mão só muda o ponto de partida da leitura, dentro do que o usuário autenticado já pode ler | n/a | Q9 = A |
| SH-07 | O `Logger` grava só as chaves de `LOG_ALLOWED_KEYS`, em qualquer nível do objeto. Chaves fora da lista são descartadas sem erro, e a linha ganha `droppedKeys` com a quantidade descartada (sem os nomes) | n/a | Q10 = B, RF-15 |
| SH-08 | Lista inicial de `LOG_ALLOWED_KEYS`: `event`, `outcome`, `errorName`, `logId`, `messageId`, `purchaseId`, `invoiceId`, `customerId`, `referenceDate`, `count`, `entriesCreated`, `closedCount`, `failures`, `durationMs`. Acrescentar uma chave é uma mudança de código no `shared`, revisada no PR. Ficam fora de propósito: `holderName`, `name`, `cardId`, `cardEnding`, `payload`, `body`, `rawBody`, `message`. **Atualizado no NFR Design da U2:** a lista final está no padrão P9 de `nfr-design/nfr-design-patterns.md` (`event` virou `eventName`, entraram `eventType`, `entryId`, `stage`, `requestId` e `traceId`) | n/a | Q10 = B, RF-15 |
| SH-09 | O `Logger` acrescenta `level` (`info` ou `error`) e `timestamp` (ISO 8601 do `Clock`) e grava uma linha JSON por entrada. Texto com mais de 256 caracteres é cortado. Objetos com mais de 3 níveis são cortados no terceiro | n/a | Premissa 5 |
| SH-10 | `Clock.today()` é a data civil de `now()` em `America/Sao_Paulo` | n/a | RNF-MNT-02 |
| SH-11 | `IdGenerator.newId()` devolve um UUID v7. No mesmo processo, um id gerado depois é sempre maior na comparação de texto, inclusive no mesmo milissegundo (contador monotônico do RFC 9562) | n/a | Q8 = C |
| SH-12 | Mensagens de erro trazem o nome do campo e a regra violada, nunca o valor recebido. O `name` do erro é igual ao nome da classe | n/a | RF-15, RNF-CON-03 |

## 2. `customers`

| ID | Regra | Erro | Origem |
|---|---|---|---|
| CU-01 | Chave do cliente (`nameKey`): nome sem espaços nas pontas, com espaços internos repetidos reduzidos a um, em forma Unicode NFC e em minúsculas (`toLocaleLowerCase('pt-BR')`). Dois cadastros com a mesma chave são o mesmo cliente. `UNIQUE` no banco | n/a | Q5 = C, F2 = B |
| CU-02 | Nome obrigatório, sem espaços nas pontas, de 1 a 120 caracteres depois de remover os espaços das pontas. O nome gravado é o da primeira entrada e não muda nos upserts | `RangeError` | Q6 = A, F2 = B |
| CU-03 | Vencimento só em 5, 10, 15, 20 ou 25. Qualquer outro valor, incluindo fração e texto, é recusado | `RangeError` | RF-31, US-4.2 #1 |
| CU-04 | Pelo menos um `cardId`. Cada um com 1 a 64 caracteres, sem espaço nem caractere de controle, sem repetição na mesma chamada | `RangeError` | Q6 = A |
| CU-05 | Cliente novo (chave sem cadastro): grava o cliente e todos os cartões. Resultado `created` | n/a | Q5 = C |
| CU-06 | Cliente existente: o cadastro é um upsert do vencimento e da lista de cartões. Os cartões novos da lista são acrescentados. Os cartões já gravados que não vieram na lista são mantidos (nenhum cartão é retirado) | n/a | F1, F4 = B |
| CU-07 | Um `cardId` que já pertence a outro cliente recusa o cadastro inteiro, sem gravar nada | `CustomerConflictError` (`card-owned-by-other-customer`) | RF-06, F1 |
| CU-08 | Vencimento diferente do gravado: troca só se o cliente não tem nenhuma fatura (`CustomerInvoicesPort.hasInvoices` falso). Se tem, recusa o cadastro inteiro, sem gravar nada | `CustomerConflictError` (`due-day-change-with-invoices`) | F3 = B, Q7 |
| CU-09 | Resultado do upsert: `updated` se o vencimento mudou ou se algum cartão foi acrescentado. `unchanged` se nada mudou. Duas chamadas com a mesma entrada deixam o mesmo estado, e a segunda devolve `unchanged` | n/a | Q5 = C, `seed-spec.md` |
| CU-10 | O `id` do cliente é um UUID v7 gerado pelo `IdGenerator` | n/a | Q8 = C |
| CU-11 | O vencimento não muda por nenhum outro caminho: não há tela nem comando de alteração (Q7 = A). O upsert da seed (CU-08) é o único | n/a | Q7 = A, F3 = B |
| CU-12 | O cadastro inteiro roda em uma transação: as leituras, a troca do vencimento e a gravação dos cartões são confirmadas juntas ou desfeitas juntas | n/a | CU-07, CU-08 |
| CU-13 | `findByCardId` compara o `cardId` exatamente (sem normalizar). Cartão sem dono devolve `null`. A U3 transforma `null` em `UnknownCardError` | n/a | RF-06 |
| CU-14 | `listCustomers` ordena por `id` crescente (ordem de criação). A posição do cursor é `{ id }` do último item. `nextCursor` é `null` na última página | `InvalidCursorError` | Q8 = C, US-6.6 |
| CU-15 | `getCustomer` com id que não tem o formato de UUID devolve `null` (a API responde 404), sem consultar o banco | n/a | US-6.2 |

## 3. `cycles`

| ID | Regra | Erro | Origem |
|---|---|---|---|
| CY-01 | `closingOffsetDays` é inteiro de 1 a 20. Padrão 7. O valor vem da configuração (parâmetro global), e trocá-lo não exige mudança de código | `RangeError` em `createCycleCalculator` | Q1 = A, RF-31, US-4.2 #5 |
| CY-02 | Fechamento = vencimento menos `closingOffsetDays` dias corridos, sem ajuste para fim de semana ou feriado | `RangeError` se o vencimento não é `IsoDate` | RF-31, premissa 2, US-4.2 #2 a #4 |
| CY-03 | O vencimento de um ciclo cai sempre no `dueDay` do cliente. Como `dueDay` é no máximo 25, todo mês tem esse dia | n/a | RF-31 |
| CY-04 | Data de captura = data civil de `purchase.created` em `America/Sao_Paulo`, com o fuso histórico da IANA (inclui o horário de verão anterior a 2019) | n/a | RF-32 |
| CY-05 | `createdAt` aceito: `YYYY-MM-DDTHH:mm`, com segundos e fração de segundo opcionais (qualquer número de dígitos, usados até o milissegundo) e fuso `Z` ou `±hh:mm` opcional. Sem fuso, o instante é UTC. Data sem hora, texto fora do formato e data inexistente são recusados | `RangeError` | Q3 = B |
| CY-06 | O ciclo de uma data de captura é o de menor vencimento cujo fechamento é maior ou igual à data (fechamento inclusive). O início é o fechamento do ciclo anterior mais 1 dia. Toda data pertence a exatamente um ciclo | `RangeError` se a data não é `IsoDate` ou se `dueDay` é inválido | RF-32, US-4.1 |
| CY-07 | `advanceCycle(c, n)`: o ciclo `n` meses depois de `c`, com vencimento no mesmo `dueDay`. `n` é inteiro maior ou igual a 0, e `n = 0` devolve um ciclo igual a `c`. Só `c.dueDate` é usado, e o dia dele precisa ser `dueDay` | `RangeError` | RF-33 |
| CY-08 | Transição do parâmetro (Q2 = A): faturas existentes mantêm as datas gravadas, e o novo valor vale para os ciclos ainda sem fatura. O primeiro ciclo novo começa no dia seguinte ao fechamento gravado da última fatura. O `CycleCalculator` só conhece o valor atual. A aplicação desta regra, com as datas gravadas, fica no `InvoiceAllocator` da U3 | n/a | Q2 = A |
| CY-09 | Valores de `CycleRule` e rótulos da tela: `regular` = "Ciclo da compra" (parcela no ciclo previsto, incluindo as parcelas 2 a N), `late-arrival-shift` = "Deslocado: ciclo já fechado" (RF-38), `closed-invoice-credit` = "Crédito na fatura aberta" (RF-35). A U3 pode acrescentar valores no Functional Design dela | n/a | Q4 = A |
| CY-10 | Todas as funções do `CycleCalculator` são puras: sem relógio, sem banco e sem estado | n/a | `components.md` |

## 4. Pontos para as próximas etapas

| Ponto | Etapa |
|---|---|
| CU-08 depende de `CustomerInvoicesPort`, implementada pelo `invoices` na U3. Até lá, a seed (U8) e os testes usam uma implementação em memória | U3, Code Generation |
| Corrida entre CU-08 e a criação da primeira fatura: se um evento cria a fatura entre a consulta `hasInvoices` e a troca do vencimento, a fatura fica com o vencimento antigo. A seed roda antes dos eventos, e o volume é de workshop. O bloqueio (linha do cliente travada no cadastro e lida com trava compartilhada na alocação) é decidido no NFR Design da U3, junto com o padrão de bloqueio de linha | U3, NFR Design |
| CY-08 (datas gravadas prevalecem) é aplicada na alocação | U3, Functional Design |
| Padrão e teto de `limit` | U6, NFR Design |
| Origem do `closingOffsetDays` no ambiente (variável ou parâmetro do SSM) | U2, NFR Requirements ou Infrastructure Design |

## 5. Rastreabilidade

| Critério ou cenário | Regras |
|---|---|
| US-4.2 #1 (só 5, 10, 15, 20, 25) | CU-03 |
| US-4.2 #2 (vencimento 10/jan, fechamento 03/jan) | CY-02 |
| US-4.2 #3 (5/mar/2027 fecha em 26/fev, 5/mar/2028 em 27/fev) | CY-02 |
| US-4.2 #4 (5/jan fecha em 29/dez) | CY-02 |
| US-4.2 #5 (parâmetro alterado sem mudar o código) | CY-01, CY-08 |
| S29 (alocação por ciclo, `C10`) | CY-04, CY-06 |
| S30 (ciclo sem lançamentos) | CY-06 (a fatura de 10/fev não é criada: U3) |
| S31 (fronteira de fuso às 03:00 UTC) | CY-04, CY-05 |
| S32 (fechamento e cadastro) | CU-03, CY-01, CY-02 |
| US-4.3 #2 (parcelas em 10/jan, 10/fev e 10/mar) | CY-06, CY-07 |
| Seed idempotente (`seed-spec.md`, seção 1) | CU-01, CU-05, CU-06, CU-09 |
| US-6.2 e US-6.6 (lista de clientes paginada) | SH-04, SH-05, CU-14 |
| RF-15 e RNF-CON-03 (sem dados pessoais no log) | SH-07, SH-08, SH-12 |
