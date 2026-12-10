# Esclarecimentos do Functional Design: U2 `domain-base`

Respostas lidas do plano: Q1 = A, Q2 = A, Q3 = B, Q4 = A, Q5 = C, Q6 = A, Q7 = A, Q8 = C, Q9 = A, Q10 = B, Q11 = B.

As respostas são compatíveis entre si. A Q5 = C (nome único, cadastrar o mesmo nome devolve o cliente existente) deixa dois casos sem regra. Os casos abaixo acontecem, por exemplo, quando o arquivo da seed é editado entre duas execuções com o mesmo `runId`.

Fica fora destas perguntas, porque já tem regra: um `cardId` que pertence a outro cliente sempre lança erro, já que cada cartão tem um único dono (RF-06 depende disso).

## Follow-up 1
Um cadastro chega com um nome que já existe, mas com dados diferentes do cliente gravado (outro dia de vencimento, ou outra lista de `cardIds`). O que o `registerCustomer` faz?

A) Lança erro se o vencimento for diferente ou se a lista de cartões não for exatamente a mesma. Só uma entrada idêntica devolve o cliente existente

B) Lança erro se o vencimento for diferente. Cartões novos da lista são acrescentados ao cliente, e os cartões já gravados que faltam na lista são mantidos

C) Devolve o cliente existente sem alterar nada e ignora as diferenças

D) Other (please describe after [Answer]: tag below)

[Answer]: D. "Fazer um upsert para o vencimento e a lista de cartões" (resposta no chat, 2026-12-10)

## Follow-up 2
Como dois nomes são comparados para decidir se são o mesmo cliente? A Q6 = A já remove os espaços das pontas.

A) Comparação exata depois de remover os espaços das pontas (`Ana Souza` e `ana souza` são clientes diferentes)

B) Sem diferenciar maiúsculas de minúsculas e com espaços internos repetidos reduzidos a um (`Ana  Souza` e `ana souza` são o mesmo cliente). O nome gravado é o da primeira entrada

C) Other (please describe after [Answer]: tag below)

[Answer]: B. "É o mesmo cliente" (resposta no chat, 2026-12-10)

## Rodada 2

O upsert do Follow-up 1 entra em conflito com uma resposta anterior e deixa um caso sem regra:

- A Q7 = A diz que o vencimento é fixo nesta versão e que o desenho não trata a troca. O upsert troca o vencimento de um cliente que pode já ter faturas.
- "Upsert da lista de cartões" pode significar acrescentar os cartões novos ou substituir a lista inteira. Na substituição, um cartão retirado deixa de ter dono, e os eventos seguintes dele vão para a DLQ (RF-06).

## Follow-up 3
Como o upsert trata a mudança do dia de vencimento, dado que a Q7 = A dizia que ele era fixo?

A) O upsert troca o vencimento. A Q7 passa a valer só para a tela (não há tela de alteração). Faturas já criadas mantêm as datas gravadas, e o novo vencimento vale a partir do primeiro ciclo sem fatura, que começa no dia seguinte ao fechamento gravado da última fatura (mesma regra de transição da Q2 = A). A U3 aplica essa regra na alocação

B) O upsert troca o vencimento só se o cliente ainda não tem nenhuma fatura. Com fatura, lança erro. Exige uma porta para o `customers` perguntar ao `invoices` se há faturas

C) O vencimento continua fixo (Q7 = A vale). Vencimento diferente lança erro, e o upsert vale só para a lista de cartões

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Follow-up 4
Como o upsert trata a lista de cartões?

A) Substitui a lista: acrescenta os cartões novos e retira os que não vieram. Eventos futuros de um cartão retirado vão para a DLQ. Os lançamentos já gravados não mudam

B) Acrescenta os cartões novos e mantém os já gravados que não vieram na lista (nenhum cartão é retirado)

C) Other (please describe after [Answer]: tag below)

[Answer]: B
