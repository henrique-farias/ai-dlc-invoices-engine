# Esclarecimentos do Functional Design: U3 `ledger-core`

Base: respostas de `ledger-core-functional-design-plan.md` (Q1 = A, Q2 = A, Q3 = A, Q4 = A, Q5 = A, Q6 = C, Q7 = D, Q8 = A, Q9 = A, Q10 = B, Q11 = B, Q12 = B, Q13 = B, Q14 = A, Q15 = C, Q16 = A, Q17 = A, Q18 = A, Q19 = B, Q20 = B).

As respostas abaixo ficaram em conflito ou deixam casos sem regra. Preencha a letra depois de cada `[Answer]:`. Se nenhuma opção servir, use a última e descreva.

## Follow-up 1
**Conflito entre Q6 e Q7.** Q6 = C diz que, em `reversed`, `issuerAmount` é o valor deste estorno (incremento). A resposta de Q7 trata `issuerAmount` como o valor que **resta** da compra: 0 significa estorno total, e um valor igual ao original significa que nada foi estornado. As duas leituras dão créditos diferentes para o mesmo evento. Por exemplo, compra de 15000 e `reversed` com `issuerAmount` 5000: pelo incremento, o crédito é 5000; pelo restante, o crédito é 10000.

Qual regra vale para `reversed`?

A) Restante (Q6 = B para `reversed`): `issuerAmount` é o valor que resta da compra depois do estorno. Crédito = restante anterior menos `issuerAmount`. `issuerAmount` 0 estorna tudo o que resta. `issuerAmount` igual ao restante anterior dá crédito 0 e o evento é registrado como `ignored`. `issuerAmount` maior que o restante anterior é inválido (DLQ, RF-36). `voided` continua estornando tudo o que resta (Q6 = C)

B) Incremento (Q6 = C), com uma exceção: `issuerAmount` 0 estorna tudo o que resta. Um valor maior que zero é o valor deste estorno. Se o estorno deixar a compra zerada, ele é aplicado normalmente (não vira `ignored`)

C) Incremento (Q6 = C) sem exceção, como na pergunta original: `issuerAmount` 0 é registrado como `ignored`, sem lançamento

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Follow-up 2
**Estorno e `canceled` na mesma compra.** Q10 = B tira do total os débitos `canceled`, e Q11 = B torna `canceled` final. Se a compra também tiver créditos de estorno, o total pode descontar duas vezes o mesmo dinheiro (o débito sai e o crédito continua). Como tratar?

A) `canceled` tira do total os débitos **e** os créditos de estorno da compra (a compra inteira deixa de contar, em faturas abertas). Estorno que chega depois de `canceled` é registrado como `ignored`, sem crédito. Faturas fechadas não mudam

B) `canceled` tira só os débitos. Os créditos continuam contando. Estorno que chega depois de `canceled` é inválido (DLQ)

C) `canceled` tira só os débitos. Os créditos continuam contando. Estorno depois de `canceled` é aplicado normalmente

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Follow-up 3
**`canceled` em compra de valor negativo.** Pela Q8 = A, uma compra com `issuerAmount` negativo vira um lançamento de crédito. O que um `canceled` faz com ela?

A) O mesmo que em uma compra comum: o crédito do lojista passa a `canceled` e sai do total (fatura aberta). `confirmed` só atualiza o status

B) `canceled` e `confirmed` de compra negativa são registrados como `ignored`, e o crédito do lojista não muda

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Follow-up 4
**`voided` pendente.** Pela Q6 = C, o crédito do `voided` é tudo o que resta da compra, e não o `issuerAmount` do evento. Quando o `voided` chega antes do `approved`, o valor ainda não é conhecido. O que a lista de pendentes mostra e o que acontece com um `voided` sem nada a estornar?

A) A lista mostra o `issuerAmount` do evento, só como informação. Ao aplicar, o crédito é o restante da compra. Se o restante já for 0 (por exemplo, dois `voided`), o evento é registrado como `ignored`

B) A lista mostra o valor vazio para `voided` (aparece como "total da compra"). Na aplicação, como em A

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Follow-up 5
**Nome da rota de pendentes.** Pela Q12 = B, a lista mostra estornos e também `canceled` e `confirmed` pendentes, com o tipo de cada um. O desenho da U6 usava `GET /v1/pending-reversals` e `PendingReversalView`, com a ressalva de que o nome poderia mudar.

A) Trocar para `GET /v1/pending-events` e `PendingEventView`, com filtro opcional por tipo (`type=reversed,voided`). A tela de pendentes da U7 mostra todos os tipos

B) Manter `GET /v1/pending-reversals` e `PendingReversalView`, mesmo com os outros tipos na lista

C) Other (please describe after [Answer]: tag below)

[Answer]: A
