# Modelo de lógica de negócio: U2 `domain-base`

Tipos em `domain-entities.md`. Regras citadas pelo ID de `business-rules.md`. Pseudocódigo independente de biblioteca. As datas são `IsoDate` e as contas de dias usam o calendário gregoriano.

## 1. `cycles`

### 1.1 `createCycleCalculator(config)`

1. Se `closingOffsetDays` não é inteiro de 1 a 20, lança `RangeError` (CY-01).
2. Devolve um objeto com as quatro funções abaixo, todas puras (CY-10).

### 1.2 `toCaptureDate(createdAt)`

1. Confere o formato de CY-05. Fora do formato: `RangeError`.
2. Sem fuso no texto, acrescenta `Z` (Q3 = B).
3. Corta a fração de segundo no terceiro dígito.
4. Converte para instante. Se a data ou a hora não existem (por exemplo `2027-02-30T10:00Z` ou `25:00`), lança `RangeError`.
5. Devolve a data civil do instante em `America/Sao_Paulo` (CY-04).

Exemplos (S29, S31):

| `createdAt` | Data de captura |
|---|---|
| `2026-12-20T15:00:00Z` | `2026-12-20` |
| `2027-01-04T01:30:00Z` | `2027-01-03` (22:30 em São Paulo) |
| `2027-01-04T02:59:59Z` | `2027-01-03` |
| `2027-01-04T03:00:00Z` | `2027-01-04` |
| `2027-01-04T03:00:00` (sem fuso, lido como UTC) | `2027-01-04` |
| `2024-01-31T20:58:37.426405+00:00` (formato da Stark) | `2024-01-31` |

### 1.3 `closingDateFor(dueDate)`

1. `assertIsoDate(dueDate)` (SH-02).
2. Devolve `dueDate - closingOffsetDays` dias (CY-02).

Exemplos com `closingOffsetDays = 7` (US-4.2): `2027-01-10` dá `2027-01-03`. `2027-03-05` dá `2027-02-26`. `2028-03-05` dá `2028-02-27`. `2027-01-05` dá `2026-12-29`. Com `closingOffsetDays = 5`, `2027-01-10` dá `2027-01-05`.

### 1.4 `resolveCycle(captureDate, dueDay)`

1. `assertIsoDate(captureDate)` e `isDueDay(dueDay)`. Falha: `RangeError`.
2. Seja `M` o mês de `captureDate`. Para cada mês `m` de `M` a `M + 2`, em ordem:
   1. `due = data(ano de m, mês de m, dueDay)`.
   2. `closing = closingDateFor(due)`.
   3. Se `closing >= captureDate`, este é o ciclo. Vai para o passo 3.
3. `previousDue = due - 1 mês` e `startDate = closingDateFor(previousDue) + 1 dia`.
4. Devolve `{ dueDate: due, closingDate: closing, startDate }`.

Por que três meses bastam: com `dueDay` de 5 a 25 e deslocamento de 1 a 20, o fechamento do vencimento de `M - 1` é no máximo o dia 24 de `M - 1`, antes de qualquer data de `M`, então a busca não precisa voltar. O fechamento do vencimento de `M + 2` é no mínimo o dia 13 de `M + 1` (dia 5 menos 20 dias), depois de qualquer data de `M`. A busca sempre termina dentro da janela. O teste de oráculo (seção 4) confere isso para todas as combinações.

Exemplos do `C10` (`dueDay = 10`, deslocamento 7, `test-scenarios.md`):

| Captura | Ciclo (início, fechamento, vencimento) |
|---|---|
| `2026-12-20` | `2026-12-04`, `2027-01-03`, `2027-01-10` |
| `2027-01-03` | `2026-12-04`, `2027-01-03`, `2027-01-10` (fechamento inclusive) |
| `2027-01-04` | `2027-01-04`, `2027-02-03`, `2027-02-10` |
| `2027-02-10` | `2027-02-04`, `2027-03-03`, `2027-03-10` (S30: pula 10/fev) |

### 1.5 `advanceCycle(cycle, offset, dueDay)`

1. `offset` precisa ser inteiro maior ou igual a 0. `cycle.dueDate` precisa ser `IsoDate` com dia igual a `dueDay`. Falha: `RangeError` (CY-07).
2. `due = cycle.dueDate + offset meses`. O dia não muda, porque `dueDay <= 25` (CY-03).
3. Devolve `{ dueDate: due, closingDate: closingDateFor(due), startDate: closingDateFor(due - 1 mês) + 1 dia }`.

Só `cycle.dueDate` é lido. Assim, um ciclo montado a partir de uma fatura gravada com outro deslocamento (CY-08) avança sem erro, e as datas do resultado seguem o deslocamento atual.

Exemplo (US-4.3 #2): captura `2026-12-20`, `dueDay = 10`. `resolveCycle` dá o vencimento `2027-01-10`. `advanceCycle` com 1 e 2 dá `2027-02-10` e `2027-03-10`.

### 1.6 Transição do deslocamento (CY-08)

O `CycleCalculator` não faz esta parte. Ela fica registrada aqui como contrato para a U3:

1. A U3 resolve o ciclo pela regra atual.
2. Se já existe fatura gravada para aquele vencimento, as datas gravadas valem. Se a captura cai depois do fechamento gravado, a compra vai para o ciclo seguinte.
3. Na primeira fatura nova depois de uma troca do deslocamento, o início gravado é o fechamento gravado da fatura anterior mais 1 dia. Assim não sobra buraco nem sobreposição.

## 2. `customers`

### 2.1 `registerCustomer(input)`

Fluxo:

```mermaid
flowchart TD
    A["Validar nome, vencimento e cartões"] -->|invalido| E1["RangeError"]
    A -->|valido| B["Calcular nameKey"]
    B --> C["Abrir transacao"]
    C --> D["Buscar cliente pela nameKey com trava"]
    D --> F["Buscar donos dos cartoes"]
    F -->|cartao de outro cliente| E2["CustomerConflictError card-owned-by-other-customer"]
    F -->|ok e cliente nao existe| G["Inserir cliente e cartoes - created"]
    F -->|ok e cliente existe| H{"Vencimento mudou"}
    H -->|nao| J["Acrescentar cartoes novos"]
    H -->|sim| I{"Cliente tem fatura"}
    I -->|sim| E3["CustomerConflictError due-day-change-with-invoices"]
    I -->|nao| K["Trocar vencimento"]
    K --> J
    J --> L["updated se algo mudou, senao unchanged"]
    G --> M["Confirmar transacao"]
    L --> M
```

Texto alternativo:

1. Valida o nome (CU-02), o vencimento (CU-03) e os cartões (CU-04). Falha: `RangeError`, sem abrir transação.
2. Calcula `nameKey` (CU-01).
3. Abre a transação (CU-12). Qualquer erro dali em diante desfaz tudo.
4. `existing = repository.findByNameKey(nameKey, lock = true)`.
5. `owners = repository.findCardOwners(cardIds)`. Se algum dono é diferente de `existing?.id`, lança `CustomerConflictError('card-owned-by-other-customer')` (CU-07).
6. Se `existing` é nulo: `id = ids.newId()`, `repository.insert({ id, name, dueDay }, nameKey, clock.now())`, `repository.addCards(id, cardIds, clock.now())`. Resultado `created` (CU-05).
7. Se `existing` existe:
   1. Se `dueDay != existing.dueDay`: se `invoices.hasInvoices(existing.id)`, lança `CustomerConflictError('due-day-change-with-invoices')` (CU-08). Senão, `repository.updateDueDay(existing.id, dueDay, clock.now())`.
   2. `newCards` = cartões da entrada que não estão em `owners`. Se houver, `repository.addCards(existing.id, newCards, clock.now())` (CU-06).
   3. Resultado `updated` se o passo 7.1 trocou o vencimento ou o 7.2 acrescentou cartão. Senão, `unchanged` (CU-09).
8. Confirma a transação e devolve `{ customer, outcome }`. O nome devolvido é sempre o gravado (CU-02).

Se duas chamadas simultâneas criam o mesmo cliente novo, o `UNIQUE` de `name_key` ou de `card_id` recusa a segunda, que falha. Rodar a seed de novo resolve, porque a segunda execução encontra o cliente e devolve `unchanged`.

### 2.2 `findByCardId(cardId)`

Leitura fora de transação pelo `repository` (CU-13). Devolve o cliente ou `null`.

### 2.3 `listCustomers(page)`

1. Valida `page.limit` (SH-03).
2. Se há `cursor`: `position = decodeCursor('customers', cursor)`. Se `position.id` não é texto no formato de UUID, lança `InvalidCursorError` (SH-05).
3. Lê `limit + 1` clientes com `id > position.id` (ou desde o início), em ordem de `id` crescente (CU-14).
4. Se vieram `limit + 1`, devolve os `limit` primeiros e `nextCursor = encodeCursor('customers', { id: último.id })`. Senão, `nextCursor = null`.

### 2.4 `getCustomer(customerId)`

Id fora do formato de UUID devolve `null` sem consultar o banco (CU-15). Senão, busca pelo id.

## 3. `shared`

### 3.1 `encodeCursor(kind, position)` e `decodeCursor(kind, cursor)`

- `encodeCursor`: confere a posição (SH-04), serializa `{"k": kind, "p": position}` em JSON e codifica em base64url sem preenchimento. Posição inválida é erro de programação: `RangeError`.
- `decodeCursor`: confere o tamanho e o alfabeto, decodifica, interpreta o JSON e confere `k` e `p` (SH-05). Qualquer falha lança `InvalidCursorError`. Erros internos (do decodificador ou do `JSON.parse`) são capturados e trocados por `InvalidCursorError`.

### 3.2 `Logger`

Para cada entrada:

1. Percorre o objeto até o terceiro nível. Mantém só as chaves de `LOG_ALLOWED_KEYS` (SH-07, SH-08) e conta as descartadas. Em listas, aplica a mesma regra a cada item que é objeto.
2. Corta textos com mais de 256 caracteres (SH-09).
3. Acrescenta `level`, `timestamp` e, se houve descarte, `droppedKeys`.
4. Grava uma linha JSON (`write`, padrão: saída padrão).

O `Logger` nunca lança erro. Uma entrada que não serializa é trocada por `{ level, timestamp, eventName: 'log-serialization-failed' }`.

### 3.3 `Clock` e `IdGenerator`

- `createSystemClock()`: `now()` é o relógio do sistema. `today()` é a data civil de `now()` em `America/Sao_Paulo` (SH-10).
- `createFixedClock(instant)`: para testes, devolve sempre o mesmo instante.
- `createUuidV7Generator()`: UUID v7 monotônico no processo (SH-11).

## 4. Propriedades testáveis (PBT-01)

As propriedades viram requisitos de teste na Code Generation. Geradores (PBT-07) em `shared/testing/generators.ts`: datas de 2020 a 2035, instantes com e sem fuso e com fração de 0 a 6 dígitos, `DueDay`, deslocamento de 1 a 20, posições de cursor, entradas de log com chaves permitidas e proibidas, entradas de cadastro.

| # | Componente | Categoria | Propriedade | Regras |
|---|---|---|---|---|
| P-01 | `closingDateFor` | Invariante | Para todo `DueDay`, todo mês de 2026 a 2030 e todo deslocamento de 1 a 20, o fechamento fica exatamente `closingOffsetDays` dias antes do vencimento e é anterior a ele | CY-02, S32 |
| P-02 | `resolveCycle` | Invariante | Para toda captura e todo `DueDay`: `startDate <= captura <= closingDate`, o dia de `dueDate` é `dueDay` e `closingDate = closingDateFor(dueDate)` | CY-03, CY-06 |
| P-03 | `resolveCycle` | Oracle | O resultado é igual ao de uma busca ingênua que anda dia a dia a partir da captura até achar um dia que seja fechamento de algum vencimento no `dueDay` | CY-06 |
| P-04 | `resolveCycle` | Invariante | Exatamente um ciclo: `resolveCycle(closingDate)` e `resolveCycle(startDate)` devolvem o mesmo ciclo, e `resolveCycle(closingDate + 1 dia)` devolve o ciclo seguinte | CY-06 |
| P-05 | `advanceCycle` | Invariante | Ciclos consecutivos são contíguos: `advanceCycle(c, 1).startDate = c.closingDate + 1 dia` | CY-06, CY-07 |
| P-06 | `advanceCycle` | Induction | `advanceCycle(c, 0) = c` e `advanceCycle(c, a + b) = advanceCycle(advanceCycle(c, a), b)`, para `a` e `b` de 0 a 36 | CY-07 |
| P-07 | `toCaptureDate` | Oracle | Para instantes de 2020 a 2035, o resultado é igual à data UTC do instante menos 3 horas (São Paulo não tem horário de verão desde 2019) | CY-04 |
| P-08 | `toCaptureDate` | Invariante | Sem fuso, o resultado é igual ao do mesmo texto com `Z`. Frações com mais de 3 dígitos dão o mesmo resultado que a fração cortada em 3 | CY-05 |
| P-09 | `encodeCursor` e `decodeCursor` | Round-trip | `decodeCursor(k, encodeCursor(k, p)) = p` para todo `k` e toda posição válida | SH-04 |
| P-10 | `decodeCursor` | Invariante | Para todo texto qualquer, e para todo cursor válido decodificado com outro `kind`, o resultado é `InvalidCursorError`, e nunca outro erro | SH-05 |
| P-11 | `isDueDay` e `registerCustomer` | Invariante | Para todo inteiro de -1000 a 1000, só 5, 10, 15, 20 e 25 são aceitos | CU-03 |
| P-12 | `Logger` | Invariante | Para toda entrada com valores sentinela sob chaves proibidas, em qualquer nível, nenhuma linha gravada contém a sentinela, e `droppedKeys` é a quantidade de chaves proibidas até o terceiro nível | SH-07 |
| P-13 | `Logger` | Round-trip | Para toda entrada só com chaves permitidas e textos de até 256 caracteres, `JSON.parse` da linha sem `level` e `timestamp` é igual à entrada | SH-07, SH-09 |
| P-14 | `registerCustomer` | Idempotência | Para toda sequência de cadastros válidos, repetir a sequência deixa o repositório em memória igual, e toda chamada da repetição devolve `unchanged` | CU-09 |
| P-15 | `registerCustomer` | Invariante | Depois de qualquer sequência de cadastros (válidos, inválidos e em conflito), cada cartão tem exatamente um dono, nenhum cartão foi retirado, e uma chamada que lançou erro não mudou o repositório | CU-06, CU-07, CU-08, CU-12 |
| P-16 | `registerCustomer` | Invariante | Nomes que diferem só por maiúsculas e espaços repetidos levam ao mesmo cliente, e o nome gravado é o da primeira entrada | CU-01, CU-02 |
| P-17 | `listCustomers` | Invariante | Para todo conjunto de clientes e todo `limit` de 1 a 50, percorrer as páginas devolve cada cliente uma vez, em ordem crescente de `id`, e a última página tem `nextCursor = null` | CU-14 |
| P-18 | `IdGenerator` | Invariante | Uma sequência de ids gerada no mesmo processo é estritamente crescente na comparação de texto | SH-11 |

Componentes sem propriedade:

| Componente | Motivo |
|---|---|
| `Clock` | Adaptador do relógio. A conversão de fuso de `today()` usa a mesma função de `toCaptureDate` (P-07) |
| `assertCents` e `assertIsoDate` | Validação direta, coberta por testes de exemplo com os limites (inteiro seguro máximo, 29 de fevereiro). P-01 a P-08 usam `IsoDate` gerado |
| `getCustomer` e `findByCardId` | Leitura simples pelo repositório, sem transformação |

Cobertura de linhas de 100% em `cycles` (RNF-TST-01 e gate do plano de execução). Testes de exemplo para cada critério de US-4.2 e para as tabelas das seções 1.2 a 1.5.

## 5. Conformidade com as extensões nesta etapa

| Regra | Situação |
|---|---|
| Security Baseline, Resiliency Baseline | Desabilitadas, não verificadas |
| PBT-01 | Atendida: seção 4, com categoria por propriedade e componentes sem propriedade justificados |
| PBT-02 (round-trip) | Identificada: P-09 e P-13. Aplica-se na Code Generation |
| PBT-03 (invariantes) | Identificada: P-01, P-02, P-04, P-05, P-08, P-10, P-11, P-12, P-15, P-16, P-17, P-18 |
| PBT-04 (idempotência) | Identificada: P-14 |
| PBT-05 (oracle) | Identificada: P-03 e P-07 |
| PBT-06 (stateful) | N/A nesta unidade. P-14 e P-15 usam sequências de comandos sobre o repositório em memória, que podem virar teste com modelo na Code Generation |
| PBT-07 (geradores) | Geradores listados no início da seção 4 |
| PBT-08, PBT-09, PBT-10 | N/A nesta etapa. Valem na Code Generation (semente, framework e testes de exemplo ao lado) |
