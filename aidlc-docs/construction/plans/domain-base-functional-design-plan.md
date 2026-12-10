# Plano do Functional Design: U2 `domain-base`

Unidade: `shared` (restante, além de `shared/db` da U1), `customers` e `cycles`, em `packages/domain/src/`.
História primária: US-4.2. Fornece as funções de ciclo usadas por US-4.1, US-4.3, US-4.6 e US-5.x (U3 e U5).
Fontes lidas: `unit-of-work.md`, `unit-of-work-story-map.md`, `unit-of-work-dependency.md`, `component-methods.md` (seções 1 a 3), `requirements.md` (RF-30 a RF-33, RF-70, RNF-MNT-02, seção 8), `stories.md` (US-4.2), `test-scenarios.md` (S29 a S32), `seed-spec.md` e `foundation/code/shared-summary.md`.

## 1. Contexto da unidade

| Módulo | O que entra no desenho | Fora do desenho |
|---|---|---|
| `shared` | `Cents`, `IsoDate`, `Page`, `PageRequest`, `encodeCursor`, `decodeCursor`, `Clock`, `Logger`, erros de domínio | `shared/db` e `shared/aws` (prontos na U1). Teto de `limit` (U6, NFR Design) |
| `customers` | `Customer`, `CustomerCard`, `DueDay`, `CustomerService`, `CustomerRepository`, `CustomerQueryService`, regras de cadastro, tabelas `customers` e `cards` | Comando `seed` da CLI (U8) |
| `cycles` | `CycleConfig`, `Cycle`, `CycleCalculator` (`toCaptureDate`, `closingDateFor`, `resolveCycle`, `advanceCycle`), valores finais de `CycleRule` | Alocação em fatura e deslocamento para a próxima fatura aberta (U3) |

Premissas que este plano já adota (podem ser contestadas na revisão):

1. O ciclo de vencimento D começa no dia seguinte ao fechamento do ciclo anterior e termina no fechamento de D, inclusive (RF-32). Os ciclos de um cliente são contíguos e sem sobreposição.
2. O fechamento é `dueDate - closingOffsetDays` em dias corridos, sem ajuste para fim de semana ou feriado (US-4.2 #2 a #4).
3. Funções de `cycles` são puras e lançam `RangeError` para entrada inválida (RNF-TST-07).
4. O valor padrão e o teto de `limit` são decididos na U6. A U2 recebe o `limit` já validado.
5. O `Logger` grava JSON em uma linha por entrada, no formato aceito pelo CloudWatch.

## 2. Checklist de execução

- [x] Passo 1: analisar o contexto da unidade (definição, histórias, dependências)
- [x] Passo 2: criar este plano com as perguntas
- [x] Passo 3: coletar as respostas e verificar ambiguidades (2 rodadas de esclarecimento, Follow-ups 1 a 4)
- [x] Passo 4: gerar `domain-entities.md` (tipos de valor, `Customer`, `CustomerCard`, `Cycle`, `CycleConfig`, `CycleRule`, tabelas `customers` e `cards`)
- [x] Passo 5: gerar `business-rules.md` (validação de `IsoDate`, `Cents` e `DueDay`, regras de cadastro, regras de ciclo, cursor, `Logger`, erros)
- [x] Passo 6: gerar `business-logic-model.md` (algoritmos de `toCaptureDate`, `closingDateFor`, `resolveCycle`, `advanceCycle`, `registerCustomer`, paginação de clientes, cursor)
- [x] Passo 7: incluir a seção "Propriedades testáveis" (PBT-01) por componente
- [x] Passo 8: rastrear US-4.2 #1 a #5 e S29 a S32 às regras
- [x] Passo 9: validar o conteúdo (Mermaid e texto alternativo) e apresentar para aprovação

## 3. Perguntas

Preencha a letra depois de cada `[Answer]:`. Se nenhuma opção servir, use a última e descreva.

### Ciclos

## Question 1
Qual intervalo de valores o parâmetro global `closingOffsetDays` pode assumir? Com valores altos, o fechamento cai no mês anterior ao vencimento, e com valor 0 o fechamento coincide com o vencimento.

A) De 1 a 20 (o fechamento do dia 25 nunca passa do dia 5 do mesmo mês, e o do dia 5 nunca volta mais de um mês)

B) De 1 a 28 (qualquer valor que mantenha cada fechamento depois do fechamento do mês anterior)

C) Qualquer inteiro de 0 a 28, incluindo fechamento no próprio dia do vencimento

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 2
Quando o parâmetro `closingOffsetDays` muda (US-4.2 #5), o que acontece com as faturas que já existem?

A) Faturas já criadas mantêm as datas gravadas (início, fechamento, vencimento). O novo valor vale só para ciclos que ainda não têm fatura. O primeiro ciclo novo começa no dia seguinte ao fechamento gravado da fatura anterior, para não deixar buraco nem sobreposição

B) O cálculo usa sempre o valor atual, inclusive para faturas abertas, que têm o fechamento recalculado. Faturas fechadas não mudam

C) A mudança só é permitida com o banco vazio (troca de ambiente). O código não trata a transição

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3
`toCaptureDate` recebe `purchase.created` da Stark. Como tratar um instante sem fuso explícito (sem `Z` nem `+hh:mm`)?

A) Rejeitar com `RangeError`. Só instantes ISO 8601 com fuso explícito são aceitos (o evento vai para a DLQ)

B) Interpretar como UTC

C) Interpretar como horário de `America/Sao_Paulo`

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 4
O backlog deixou para a U2 os valores finais de `CycleRule` (regra de ciclo gravada em cada lançamento e mostrada na tela, RF-14 e RF-62). Quais valores adotar?

A) Os três provisórios: `regular` (ciclo da data de captura), `late-arrival-shift` (o ciclo já fechou, foi para a próxima fatura aberta, RF-38) e `closed-invoice-credit` (crédito cuja fatura da parcela fechou, foi para a fatura aberta atual, RF-35). A U2 define o tipo e os rótulos em português da tela, e a U3 pode acrescentar valores

B) Os três acima mais `installment` para parcelas 2 a N que caem no ciclo previsto (separa "ciclo da captura" de "ciclo da parcela")

C) Adiar a definição para o Functional Design da U3, que é quem aplica as regras. A U2 não declara `CycleRule`

D) Other (please describe after [Answer]: tag below)

[Answer]: A

### Clientes e cartões

## Question 5
A seed precisa ser idempotente (`seed-spec.md`, seção 1: rodar duas vezes não duplica clientes nem cartões). Onde fica essa garantia?

A) No `registerCustomer`: se todos os `cardIds` já pertencem a um mesmo cliente com o mesmo nome e vencimento, devolve esse cliente sem alterar nada. Se algum cartão pertence a outro cliente, ou se os dados diferem, lança erro

B) No `registerCustomer`, de forma estrita: cartão já cadastrado sempre lança erro. A CLI da U8 consulta antes e pula os clientes existentes

C) Por chave natural: o nome do cliente é único, e cadastrar o mesmo nome devolve o cliente existente

D) Other (please describe after [Answer]: tag below)

[Answer]: C

## Question 6
Quais regras de validação valem para o cadastro, além do vencimento em 5, 10, 15, 20 ou 25?

A) Nome obrigatório, sem espaços nas pontas, de 1 a 120 caracteres. Pelo menos um `cardId`. `cardId` não vazio, até 64 caracteres, sem repetição na mesma chamada. Entrada inválida lança `RangeError`

B) As mesmas de A, mas o cliente pode ser cadastrado sem cartões

C) Só o vencimento é validado. O restante fica a cargo da seed

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 7
O dia de vencimento de um cliente pode mudar depois do cadastro?

A) Não. O vencimento é fixo nesta versão (não há tela nem comando de alteração), e o desenho não trata a troca

B) Sim, por comando da CLI. Faturas existentes não mudam, e o novo vencimento vale a partir do próximo ciclo sem fatura

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 8
Em que ordem `listCustomers` devolve os clientes (a ordem define o cursor)?

A) Por nome, em ordem alfabética, com o `id` como desempate

B) Por data de cadastro, do mais antigo para o mais recente, com o `id` como desempate

C) Pelo `id` (UUID v7, que já segue a ordem de criação)

D) Other (please describe after [Answer]: tag below)

[Answer]: C

### `shared`

## Question 9
Como o cursor de paginação deve se comportar?

A) Base64url de um JSON com a posição e um campo de tipo da lista (por exemplo `customers`). Cursor malformado, de outra lista ou com campos faltando lança `InvalidCursorError` (a API responde 400). Sem assinatura, porque o cursor só muda a posição da leitura

B) Como A, mas assinado com HMAC para impedir que o cliente monte um cursor à mão

C) Base64url de um JSON com a posição, sem tipo da lista. Só a forma é validada

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 10
Como o `Logger` deve evitar dados pessoais (RF-15, RNF-CON-03)?

A) Lista de bloqueio: antes de gravar, substitui por `[REDACTED]` as chaves conhecidas (`holderName`, `payload`, `rawBody`, `body`, `name`) em qualquer nível do objeto

B) Lista de permissão: só grava chaves declaradas (por exemplo `event`, `logId`, `messageId`, `errorName`, `invoiceId`, `count`). Chaves fora da lista são descartadas

C) Só por convenção e revisão de código. O `Logger` grava o que receber

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 11
Como representar `Cents` e `IsoDate` no código?

A) Tipos marcados (branded types, por exemplo `number & { __brand: 'Cents' }`), criados só por funções de validação (`toCents`, `toIsoDate`) que lançam `RangeError`. O compilador impede passar um `number` ou `string` qualquer

B) Apelidos simples (`type Cents = number`, `type IsoDate = string`), com funções de validação usadas nas fronteiras

C) Other (please describe after [Answer]: tag below)

[Answer]: B

## 4. Propriedades testáveis previstas (PBT-01)

Lista inicial, a confirmar nos artefatos depois das respostas.

| Componente | Categoria | Propriedade |
|---|---|---|
| `closingDateFor` | Invariante | O fechamento é sempre o vencimento menos `closingOffsetDays`, para todo vencimento permitido, todo mês de 2026 a 2030 e todo valor válido do parâmetro (S32) |
| `resolveCycle` | Invariante | Para toda data de captura, o ciclo devolvido contém a data (`startDate <= captura <= closingDate`), e o vencimento cai no dia do cliente |
| `resolveCycle` | Oracle | O resultado é igual ao de uma busca ingênua, mês a mês, pelo primeiro fechamento maior ou igual à data |
| `resolveCycle` e `advanceCycle` | Invariante | Ciclos consecutivos são contíguos: o início de um é o dia seguinte ao fechamento do anterior |
| `advanceCycle` | Induction | `advanceCycle(c, a + b) = advanceCycle(advanceCycle(c, a), b)`, e `advanceCycle(c, 0) = c` |
| `toCaptureDate` | Invariante | O resultado é a data civil de São Paulo do instante (comparado com a conversão por deslocamento fixo de -03:00, válido desde 2019) e é uma `IsoDate` válida |
| `encodeCursor` e `decodeCursor` | Round-trip | `decodeCursor(encodeCursor(p)) = p` para toda posição gerada |
| `decodeCursor` | Invariante | Toda string que não veio de `encodeCursor` lança `InvalidCursorError` e nunca outro erro |
| Validação de `DueDay` | Invariante | Só 5, 10, 15, 20 e 25 são aceitos, para todo inteiro gerado |
| `Logger` | Invariante | Nenhuma linha gravada contém o valor de uma chave proibida, em qualquer nível do objeto (depende da Question 10) |
| `CustomerService.registerCustomer` | Idempotência | Cadastrar a mesma entrada duas vezes deixa o mesmo estado do repositório (depende da Question 5) |
| `CustomerQueryService.listCustomers` | Invariante | Percorrer todas as páginas devolve cada cliente uma única vez, para todo `limit` válido |

Componentes sem propriedade: `Clock` (adaptador do relógio, sem lógica além da conversão de fuso já coberta por `toCaptureDate`).
