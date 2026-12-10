# Catálogo de cenários e matriz de cobertura dos critérios de aceite

Fontes: `inception/user-stories/stories.md` (30 histórias, 97 critérios), `inception/application-design/unit-of-work-story-map.md` e `inception/requirements/requirements.md`.
Este arquivo responde à pergunta "que cenário prova cada critério, em que camada e em qual unidade". As seeds estão em `seed-spec.md` e o roteiro de execução e o Allure em `test-plan.md`.

## 1. Convenções

| Item | Convenção |
|---|---|
| ID do critério | `US-x.y #n`, com `n` na ordem em que o critério aparece em `stories.md` |
| ID do cenário | `S01` a `S47`. Um cenário pode provar vários critérios, e um critério pode ser provado em mais de uma camada |
| Cliente | `C10` é um cliente com vencimento no dia 10. Cada cenário usa um cliente próprio (ver `seed-spec.md`) |
| Ciclos do `C10` | Fatura de 10/jan/2027 cobre 04/dez/2026 a 03/jan/2027, fecha em 03/jan. Fatura de 10/fev cobre 04/jan a 03/fev. Fatura de 10/mar cobre 04/fev a 03/mar |
| Valores | Centavos. Nos textos, `15000` é R$ 150,00 |
| Datas de captura | Sempre em UTC no payload (`purchase.created`), com a data de São Paulo entre parênteses quando importa |
| Eventos | `A` = `approved`, `R` = `reversed`, `V` = `voided`, `K` = `canceled`, `F` = `confirmed`, `D` = `denied`, `Up` = `updated`. `L1`, `L2`... são os `log.id`. `P1` é o `purchase.id` |

### Camadas

| Código | Camada | Ferramenta | Onde roda |
|---|---|---|---|
| U | Unitário e propriedade | Vitest, fast-check | Local e CI |
| I | Integração com banco | Vitest, Testcontainers (PostgreSQL, driver `pg`) | Local e CI (exige Docker) |
| A | API e consumidor com dependências injetadas | Vitest, `app.inject` | Local e CI |
| E | E2E do frontend | Playwright | Ambiente `dev` (usa o Cognito real) |
| S | Smoke de aceite no ambiente | Vitest com o simulador, API real, SQS e CloudWatch Logs | Ambiente `dev` |

## 2. Cenários

Cada cenário lista o estado inicial (Dado), as ações (Quando) e o resultado (Então). As datas de captura e os valores foram escolhidos para que cada lançamento só caiba em uma fatura, o que torna o resultado verificável por total.

### E1. Ingestão

**S01. Webhook assinado válido.** Critério: US-1.1 #1.

- Dado: `C10` com um cartão. Chave de teste do simulador.
- Quando: `POST /v1/webhooks/stark` com `A(L1, 15000)` assinado sobre o corpo bruto.
- Então: `200`. A fila recebe uma mensagem cujo corpo é idêntico, byte a byte, ao corpo enviado.

**S02. Sem o header `Digital-Signature`.** Critério: US-1.1 #2.

- Quando: o mesmo `POST` sem o header.
- Então: `401` com `content-type: application/problem+json`. A fila não recebe mensagem.

**S03. Assinatura inválida.** Critério: US-1.1 #3.

- Quando: três variações: corpo alterado depois de assinar, assinatura de outra chave e assinatura truncada.
- Então: `401` nas três e a fila vazia.

**S04. Corpo fora do schema com assinatura válida.** Critério: US-1.1 #4.

- Quando: `POST` assinado com `{"qualquer":"coisa"}`.
- Então: `200` e a mensagem entra na fila (a validação é do consumidor).

**S05. Lote misto.** Critério: US-1.2 #1.

- Dado: um lote SQS com 2 registros: um evento válido e `{"qualquer":"coisa"}`.
- Então: o evento válido é aplicado uma vez. `batchItemFailures` contém só o `messageId` do inválido.

**S06. Mensagem inválida esgota as retentativas.** Critério: US-1.2 #2.

- Quando: o corpo inválido do S04 é consumido até `maxReceiveCount` (valor do Infrastructure Design da U4).
- Então: a mensagem aparece na DLQ com o corpo original. A espera tem limite de tempo e falha se estourar.

**S07. Cartão desconhecido.** Critério: US-1.2 #3.

- Dado: `cardId` sem cliente cadastrado.
- Quando: `A(L1, 15000)` com esse cartão.
- Então: reportado em `batchItemFailures` e, no ambiente, acaba na DLQ. Nenhum lançamento é criado.

**S08. Falha sem dado pessoal no log.** Critério: US-1.2 #4.

- Dado: evento com `holderName` igual a `TITULAR-SENTINELA-LGPD` e `issuerAmount: "abc"` (inválido).
- Então: o log de erro tem `messageId` e `errorName`. Nem o `holderName` nem trecho do corpo aparecem. Na camada S, uma consulta no CloudWatch Logs Insights pela sentinela devolve zero linhas.

**S09. Lote com a lista fora de ordem.** Critério: US-1.3 #1.

- Dado: lote `[R(L2, 5000, created 10:00:05), A(L1, 15000, created 10:00:00)]` do mesmo `P1`.
- Então: o `approved` é aplicado antes. O ledger tem o débito e o crédito. Nenhuma linha é gravada em pendentes.

**S10. Mesmo `log.created`.** Critério: US-1.3 #2.

- Dado: `A(L1, 15000)` e `R(L2, 5000)` do `P1` com o mesmo `log.created`.
- Quando: o lote é processado nas duas ordens de posição.
- Então: o ledger final é o mesmo. A propriedade de comutatividade (PBT) generaliza o exemplo.

### E2. Ledger

**S11. Compra à vista completa.** Critérios: US-2.1 #1, #2, #3, #4.

- Dado: `C10`, cartão com final `0011`.
- Quando: `A(L1)` com `issuerAmount` 15000, `merchantAmount` 2990, `installmentCount` 1, captura `2026-12-20T15:00:00Z` e `holderName` igual à sentinela.
- Então: um débito de 15000 (e não 2990). O lançamento guarda `log.id`, `purchase.id`, `endToEndId`, `cardId`, `cardEnding`, tipo, valor, parcela 1 de 1, data de captura, fatura, status e regra de ciclo aplicada. A sentinela não existe em nenhuma tabela (varredura do dump), na resposta da API nem no log.

**S12. Latência do webhook até a fatura.** Critério: US-2.1 #5.

- Quando: o `POST` do S11 no ambiente. O tempo zero é o instante da resposta `200`.
- Então: o lançamento aparece na rota de lançamentos da fatura em até 60 segundos. O teste consulta a cada 1 segundo e anexa o tempo medido ao Allure.

**S13. Entrega duplicada sequencial.** Critério: US-2.2 #1.

- Quando: `A(L1, 15000)` enviado duas vezes, como mensagens SQS distintas.
- Então: um único débito. A segunda entrega termina com sucesso e a DLQ fica vazia.

**S14. Entrega duplicada simultânea.** Critério: US-2.2 #3.

- Quando: 5 entregas do mesmo `L1` em paralelo.
- Então: um único conjunto de efeitos. Nenhuma entrega termina em falha.

**S15. Autorização incremental.** Critérios: US-2.2 #2, US-2.3 #1, #2.

- Dado: `C10`.
- Quando: `A(L1, 10000)` e `A(L2, 2500)` com o mesmo `endToEndId` e `log.id` diferentes (premissa: cada autorização incremental tem um `purchase.id` próprio).
- Então: dois débitos, 10000 e 2500. O total da fatura é 12500.

**S16. Estorno parcial à vista.** Critério: US-2.4 #1.

- Quando: `A(L1, 15000)` e depois `R(L2, 5000)` do mesmo `P1`.
- Então: um crédito de 5000. O total da fatura é 10000.

**S17. Cancelamento total por `voided`.** Critério: US-2.4 #2.

- Quando: `A(L1, 15000)` e depois `V(L2, 15000)`.
- Então: um crédito de 15000. O total da fatura é 0.

**S18. Estorno maior que o saldo da compra.** Critério: US-2.4 #3.

- Quando: `A(L1, 15000)`, `R(L2, 5000)` e `R(L3, 12000)`.
- Então: `L3` é rejeitado como inválido, nenhum crédito novo é criado e a mensagem vai para a DLQ. O total continua 10000.

**S19. Estorno de valor zero.** Critério: US-2.4 #4. Bloqueado por IA-03.

- Quando: `R(L2, 0)` sobre uma compra existente.
- Então: o resultado é o definido no Functional Design. O teste nasce `todo`.

**S20. `canceled`.** Critérios: US-2.5 #1 e #3 (para `canceled`).

- Quando: `A(L1, 15000)`, depois `K(L2)`, depois `K(L2)` de novo.
- Então: o status do lançamento muda, nenhum crédito é criado, e a reentrega deixa o estado igual.

**S21. `confirmed`.** Critérios: US-2.5 #2 e #3 (para `confirmed`).

- Quando: `A(L1, 15000)`, depois `F(L2)`, depois `F(L2)` de novo.
- Então: o status é atualizado e o número de lançamentos continua 1.

**S22. `denied`.** Critérios: US-2.6 #1, #3.

- Quando: `D(L1)` e depois `D(L1)` de novo.
- Então: nenhum lançamento. O `log.id` está registrado como processado. A reentrega termina com sucesso, sem DLQ.

**S23. `updated`.** Critério: US-2.6 #2.

- Quando: `Up(L1)`.
- Então: nenhum lançamento e o `log.id` fica registrado como processado.

**S24. Valor negativo do lojista.** Critérios: US-2.7 #1 e #2 (o #2 está bloqueado por IA-03).

- Quando: `A(L1)` com `issuerAmount` -2500.
- Então: o evento passa na validação Zod sem erro. O efeito no total fica `todo` até o Functional Design.

### E3. Fora de ordem

**S25. Estorno antes da compra.** Critérios: US-3.1 #1, #2, #3.

- Dado: nenhuma compra para `P1`.
- Quando: `R(L1, 5000)` do `P1`. Depois, o relógio injetado avança 365 dias. Depois, `R(L1)` é reenviado.
- Então: o estorno fica pendente e nenhum crédito é criado. Um ano depois continua pendente (não há expiração, e o schema não tem coluna de prazo). Após a reentrega existe um único pendente.

**S26. Pendente aplicado quando a compra chega.** Critérios: US-3.2 #1, #2, #3.

- Dado: dois clientes `C10`, A e B.
- Quando: no A, `R(L1, 5000)` e depois `A(L2, 15000)`. No B, `A(L2, 15000)` e depois `R(L1, 5000)`. Em seguida, `A(L2)` é reentregue no A.
- Então: nos dois, débito de 15000 e crédito de 5000, e o pendente some da lista. Os ledgers de A e B são iguais. A reentrega não cria lançamento.

**S27. `canceled` e `confirmed` antes do `approved`.** Critérios: US-3.3 #1 e #2. Bloqueado por IA-04.

- Quando: `K` e `F` chegam antes de `A` para o mesmo `P1`.
- Então: definido no Functional Design. Os testes nascem `todo`.

**S28. Lista de pendentes.** Critérios: US-3.4 #1, #2, #3.

- Dado: `C10` com 25 estornos pendentes, cada um com `P` e valor próprios.
- Quando: a lista é consultada com limite pequeno (por exemplo 10). Depois chega o `approved` do primeiro `P`.
- Então: cada item mostra `purchase.id`, `cardEnding`, valor e data do evento. O cursor percorre as páginas sem repetir item (3 páginas). O pendente resolvido deixa de aparecer. A tela mostra os mesmos dados.

### E4. Ciclos, faturas e parcelas

**S29. Alocação por ciclo.** Critérios: US-4.1 #1, #2, #3, #4, #6.

- Dado: `C10` sem faturas.
- Quando, nesta ordem, cada evento com valor diferente:
  1. `A(L1, 1000)` captura `2026-12-20T15:00:00Z`.
  2. `A(L2, 2000)` captura `2027-01-03T14:00:00Z`.
  3. `A(L3, 4000)` captura `2027-01-04T14:00:00Z`.
  4. `A(L4, 8000)` captura `2027-01-04T01:30:00Z` (03/jan às 22:30 em São Paulo).
- Então: depois do evento 1 existe exatamente uma fatura (a de 10/jan), criada no primeiro lançamento. No fim, a fatura de 10/jan soma 11000 (1, 2 e 4) e a de 10/fev soma 4000 (evento 3).

**S30. Ciclo sem lançamentos.** Critério: US-4.1 #5.

- Dado: `C10`.
- Quando: `A(L1, 5000)` captura `2026-12-20T15:00:00Z` e `A(L2, 7000)` captura `2027-02-10T15:00:00Z`.
- Então: existem as faturas de 10/jan e 10/mar. A fatura de 10/fev não existe.

**S31. Fronteira de fuso (extra, protege contra a armadilha de UTC).** Sem critério próprio, reforça US-4.1 #2, #3 e #4.

- Dado: `C10`.
- Quando: `A(L1, 100)` captura `2027-01-04T02:59:59Z` (03/jan 23:59:59 SP) e `A(L2, 200)` captura `2027-01-04T03:00:00Z` (04/jan 00:00:00 SP).
- Então: `L1` na fatura de 10/jan e `L2` na de 10/fev.

**S32. Fechamento e vencimento (funções puras e cadastro).** Critérios: US-4.2 #1 a #5.

- Quando: cadastro com vencimento 5, 10, 15, 20, 25 e com 1, 7, 30 e 0. Cálculo do fechamento: vencimento 10/jan, 5/mar/2027, 5/mar/2028 e 5/jan. Parâmetro global de dias alterado de 7 para 5.
- Então: só os cinco dias permitidos são aceitos. Fechamentos: 03/jan, 26/fev/2027, 27/fev/2028 e 29/dez. Com o parâmetro em 5, o fechamento do vencimento 10/jan é 05/jan, sem mudar o código. A propriedade: o fechamento é sempre vencimento menos o parâmetro, para todo vencimento permitido e todo mês de 2026 a 2030.

**S33. Compra parcelada em 3x.** Critérios: US-4.3 #1 a #5.

- Dado: `C10`.
- Quando: `A(L1, 10000)` com `installmentCount` 3, captura `2026-12-20T15:00:00Z`. Variações de validação: `installmentCount` ausente, 0 e -1.
- Então: três débitos, 3334, 3333 e 3333, nas faturas de 10/jan, 10/fev e 10/mar. Cada parcela guarda a captura original e "n de 3". Sem `installmentCount`, o valor assumido é 1. Com 0 ou -1, o evento é rejeitado e vai para a DLQ.

**S34. Estorno parcial de compra parcelada.** Critérios: US-4.4 #1, #2, #3.

- Dado: dois clientes `C10`, A e B, cada um com a compra do S33.
- Quando: no A, `R(L2, 4000)`. No B, `V(L2, 10000)`.
- Então: no A, créditos 0, 667 e 3333 nas parcelas 1, 2 e 3. No B, créditos 3334, 3333 e 3333. A soma dos créditos é igual ao estorno e nenhum crédito passa do valor da parcela (propriedade, com oráculo ingênuo).

**S35. Crédito em fatura aberta.** Critério: US-4.5 #1.

- Dado: `C10` com `A(L1, 6000)` em 2x, captura `2026-12-20T15:00:00Z`: parcelas de 3000 em 10/jan e 10/fev. Nenhuma fatura fechada.
- Quando: `R(L2, 3000)`.
- Então: o crédito de 3000 entra na fatura da parcela 2 (10/fev), que fica com total 0. A fatura de 10/jan continua 3000.

**S36. Crédito com a fatura da parcela já fechada.** Critérios: US-4.5 #2 e #3.

- Dado: `C10` com `A(L1, 10000)` em 3x (3334, 3333, 3333), `A(L3, 5000)` captura `2027-01-15T15:00:00Z` (fatura de 10/fev), e o job de fechamento executado com referência 04/jan/2027. A fatura de 10/jan está fechada com 3334.
- Quando: `R(L2, 7000)`. A alocação é 3333 (parcela 3), 3333 (parcela 2) e 334 (parcela 1).
- Então: o crédito de 334 da parcela 1 vai para a fatura aberta atual (10/fev), mantendo a captura de 20/dez/2026. A fatura de 10/jan continua com total 3334. A fatura de 10/fev fecha em 3333 + 5000 - 3333 - 334 = 4666. A de 10/mar fica em 0. O valor de L3 evita total negativo (IA-05).

**S37. Lançamento que chega depois do fechamento.** Critérios: US-4.6 #1 e #2.

- Dado: `C10` com `A(L1, 6000)` captura `2026-12-20T15:00:00Z`, e o job executado com referência 04/jan/2027 (fatura de 10/jan fechada com 6000).
- Quando: `A(L2, 3000)` captura `2027-01-02T15:00:00Z`, que pelo ciclo pertence à fatura de 10/jan.
- Então: o lançamento entra na fatura de 10/fev com captura 02/jan. A regra de ciclo aplicada registra o deslocamento. A fatura de 10/jan continua em 6000.

**S38. Total da fatura.** Critérios: US-4.7 #1, #2 e #3 (o #3 está bloqueado por IA-05).

- Dado: `C10` com `A(L0, 7000)` captura `2026-12-20T15:00:00Z` (fatura de 10/jan, em aberto).
- Quando: `A(L1, 10000)` captura `2027-01-10T15:00:00Z`, `A(L2, 2500)` captura `2027-01-12T15:00:00Z` e `R(L3, 3000)` do `P1`.
- Então: a fatura de 10/fev soma 10000 + 2500 - 3000 = 9500, sem carregar os 7000 da fatura anterior. O caso de créditos maiores que débitos fica `todo`.

### E5. Fechamento

**S39. Fechamento por data de referência.** Critérios: US-5.1 #1 a #4.

- Dado: `C10` com `A(L1, 6000)` captura `2026-12-20T15:00:00Z`, `A(L2, 1500)` captura `2027-01-04T02:30:00Z` (03/jan 23:30 SP, dia do fechamento) e `A(L3, 9000)` captura `2027-01-10T15:00:00Z`.
- Quando: o job roda com referência 03/jan/2027.
- Então: a fatura de 10/jan fica fechada com 7500 (inclui `L2`). A de 10/fev continua aberta. O job não aciona nenhum canal de notificação (nenhuma porta de envio é chamada e a role do job não tem permissão de SNS nem SES). A parte "no horário agendado" do critério #3 depende do IA-06.

**S40. Fechamento manual.** Critérios: US-5.2 #1 e #2.

- Dado: `C10` com `A(L1, 6000)` captura `2026-12-20T15:00:00Z` e `A(L3, 9000)` captura `2027-01-10T15:00:00Z`.
- Quando: o job é invocado com referência 03/fev/2027. Depois, com `2027-02-30`, `ontem` e vazio.
- Então: as faturas de 10/jan e 10/fev ficam fechadas. Para as três datas inválidas, o retorno é um erro claro e nenhuma fatura muda.

**S41. Idempotência do fechamento.** Critérios: US-5.3 #1, #2, #3.

- Dado: dois clientes `C10` com o estado do S39.
- Quando: no primeiro, o job roda duas vezes com a mesma referência. No segundo, duas invocações simultâneas.
- Então: no primeiro, status, totais e data de fechamento idênticos após a segunda execução. No segundo, cada fatura foi fechada uma única vez.

### E6. Consulta

**S42. Autenticação e perfil somente leitura.** Critérios: US-6.1 #1 a #5.

- Quando: abrir a tela sem sessão. Entrar com o analista de teste. Chamar a API com JWT, sem JWT, com JWT malformado e com JWT expirado. Enviar `POST`, `PUT`, `PATCH` e `DELETE` às rotas `/v1/*`. Ler os textos da interface.
- Então: redirecionamento para a Hosted UI do Cognito. Após o login, a API responde `200`. Sem JWT ou com JWT inválido, `401`. As rotas de escrita não existem (`404` ou `405`). Textos em português, com `lang="pt-BR"`.

**S43. Lista de clientes.** Critérios: US-6.2 #1 e #2.

- Dado: os clientes base (um por vencimento) e os clientes dos cenários da execução.
- Então: a lista mostra nome e dia de vencimento. Com limite pequeno, o cursor percorre todas as páginas sem repetir cliente.

**S44. Faturas de um cliente.** Critérios: US-6.3 #1, #2, #3.

- Dado: o cliente do S29 e o cliente base sem faturas.
- Quando: abrir cada um. No primeiro, enviar um novo evento e recarregar.
- Então: cada fatura mostra ciclo, vencimento, status e total. O total da fatura aberta reflete o novo lançamento. O cliente sem faturas mostra a mensagem de ausência.

**S45. Lançamentos de uma fatura.** Critérios: US-6.4 #1, #2, #3.

- Dado: um cliente de volume com 600 lançamentos de 100 na mesma fatura, e os clientes dos S36 e S37.
- Então: cada lançamento mostra tipo, valor, parcela, captura, `cardEnding`, status e regra de ciclo. A lista é paginada, cada página tem menos de 1 MB, e a soma das páginas dá 600 itens distintos. Os lançamentos deslocados dos S36 e S37 exibem a regra que explica o deslocamento.

**S46. Navegação em até 3 cliques.** Critérios: US-6.5 #1 e #2.

- Quando: o analista logado vai da lista de clientes até os lançamentos de uma fatura.
- Então: no máximo 3 cliques, contados por um helper que envolve as ações de clique do teste.

**S47. Erros e paginação padronizados.** Critérios: US-6.6 #1, #2, #3.

- Quando: cliente inexistente, cursor inválido, parâmetro fora do formato, rota inexistente e (no ambiente) chamada sem JWT.
- Então: erros em `application/problem+json`. As rotas usam `/v1`, kebab-case e plural, e os campos usam camelCase (verificado contra o schema Zod das respostas). Uma lista com mais itens traz o cursor da próxima página. Ressalva NP-03 para o `401` do API Gateway.

## 3. Matriz: critério, cenário, camada e situação

Situação: **Pronto** (escrevível hoje), **Bloqueado** (depende de decisão listada em `requirements.md`, seção 10), **Parcial** (parte do critério depende de decisão).

### E1. Ingestão (U4)

| Critério | Cenário | Camadas | Unidade | Situação |
|---|---|---|---|---|
| US-1.1 #1 | S01 | A, S | U4 | Pronto |
| US-1.1 #2 | S02 | A, S | U4 | Pronto |
| US-1.1 #3 | S03 | A, S | U4 | Pronto |
| US-1.1 #4 | S04 | A, S | U4 | Pronto |
| US-1.2 #1 | S05 | A | U4 | Pronto |
| US-1.2 #2 | S06 | S | U4 | Pronto |
| US-1.2 #3 | S07 | I, S | U4 | Pronto |
| US-1.2 #4 | S08 | A, S | U4 | Pronto |
| US-1.3 #1 | S09 | I | U4 | Pronto |
| US-1.3 #2 | S10 | U, I | U4 | Pronto |

### E2. Ledger (U3)

| Critério | Cenário | Camadas | Unidade | Situação |
|---|---|---|---|---|
| US-2.1 #1 | S11 | I, S | U3 | Pronto |
| US-2.1 #2 | S11 | I, S | U3 | Pronto |
| US-2.1 #3 | S11 | I | U3 | Pronto |
| US-2.1 #4 | S11 | I, S | U3 | Pronto |
| US-2.1 #5 | S12 | S | U3 | Pronto |
| US-2.2 #1 | S13 | I, S | U3 | Pronto |
| US-2.2 #2 | S15 | I | U3 | Pronto |
| US-2.2 #3 | S14 | I, S | U3 | Pronto |
| US-2.3 #1 | S15 | I, S | U3 | Pronto |
| US-2.3 #2 | S15 | I, S | U3 | Pronto |
| US-2.4 #1 | S16 | I, S | U3 | Pronto |
| US-2.4 #2 | S17 | I, S | U3 | Pronto |
| US-2.4 #3 | S18 | I, S | U3 | Pronto |
| US-2.4 #4 | S19 | I | U3 | Bloqueado (IA-03) |
| US-2.5 #1 | S20 | I, S | U3 | Pronto |
| US-2.5 #2 | S21 | I, S | U3 | Pronto |
| US-2.5 #3 | S20, S21 | I | U3 | Pronto |
| US-2.6 #1 | S22 | I | U3 | Pronto |
| US-2.6 #2 | S23 | I | U3 | Pronto |
| US-2.6 #3 | S22 | I | U3 | Pronto |
| US-2.7 #1 | S24 | A | U3 | Pronto |
| US-2.7 #2 | S24 | I | U3 | Bloqueado (IA-03) |

### E3. Fora de ordem (U3, U6)

| Critério | Cenário | Camadas | Unidade | Situação |
|---|---|---|---|---|
| US-3.1 #1 | S25 | I, S | U3 | Pronto |
| US-3.1 #2 | S25 | I | U3 | Pronto |
| US-3.1 #3 | S25 | I | U3 | Pronto |
| US-3.2 #1 | S26 | I, S | U3 | Pronto |
| US-3.2 #2 | S26 | U, I, S | U3 | Pronto |
| US-3.2 #3 | S26 | I | U3 | Pronto |
| US-3.3 #1 | S27 | I | U3 | Bloqueado (IA-04) |
| US-3.3 #2 | S27 | I | U3 | Bloqueado (IA-04) |
| US-3.4 #1 | S28 | I, E | U6, U7 | Pronto |
| US-3.4 #2 | S28 | I, E | U6, U7 | Pronto |
| US-3.4 #3 | S28 | I | U6 | Pronto |

### E4. Ciclos, faturas e parcelas (U2, U3)

| Critério | Cenário | Camadas | Unidade | Situação |
|---|---|---|---|---|
| US-4.1 #1 | S29 | U, I, S | U3 | Pronto |
| US-4.1 #2 | S29 | U, I, S | U3 | Pronto |
| US-4.1 #3 | S29 | U, I, S | U3 | Pronto |
| US-4.1 #4 | S29, S31 | U, I | U3 | Pronto |
| US-4.1 #5 | S30 | I, S | U3 | Pronto |
| US-4.1 #6 | S29 | I, S | U3 | Pronto |
| US-4.2 #1 | S32 | U, I | U2 | Pronto |
| US-4.2 #2 | S32 | U | U2 | Pronto |
| US-4.2 #3 | S32 | U | U2 | Pronto |
| US-4.2 #4 | S32 | U | U2 | Pronto |
| US-4.2 #5 | S32 | U | U2 | Pronto |
| US-4.3 #1 | S33 | U, I, S | U3 | Pronto |
| US-4.3 #2 | S33 | I, S | U3 | Pronto |
| US-4.3 #3 | S33 | I, S | U3 | Pronto |
| US-4.3 #4 | S33 | A | U3 | Pronto (formato por premissa, IA-01) |
| US-4.3 #5 | S33 | A, S | U3 | Pronto |
| US-4.4 #1 | S34 | U, I, S | U3 | Pronto |
| US-4.4 #2 | S34 | U, I | U3 | Pronto |
| US-4.4 #3 | S34 | U | U3 | Pronto |
| US-4.5 #1 | S35 | I, S | U3 | Pronto |
| US-4.5 #2 | S36 | I, S | U3 | Pronto (ressalva NP-02) |
| US-4.5 #3 | S36 | I, S | U3 | Pronto |
| US-4.6 #1 | S37 | I, S | U3 | Pronto |
| US-4.6 #2 | S37 | I, S | U3 | Pronto |
| US-4.7 #1 | S38 | I, S | U3 | Pronto |
| US-4.7 #2 | S38 | I, S | U3 | Pronto |
| US-4.7 #3 | S38 | I | U3 | Bloqueado (IA-05) |

### E5. Fechamento (U5)

| Critério | Cenário | Camadas | Unidade | Situação |
|---|---|---|---|---|
| US-5.1 #1 | S39 | I, S | U5 | Pronto |
| US-5.1 #2 | S39 | I, S | U5 | Pronto |
| US-5.1 #3 | S39 | I | U5 | Parcial (horário do agendamento, IA-06) |
| US-5.1 #4 | S39 | I, U | U5 | Pronto |
| US-5.2 #1 | S40 | I, S | U5 | Pronto |
| US-5.2 #2 | S40 | I, S | U5 | Pronto |
| US-5.3 #1 | S41 | I, S | U5 | Pronto |
| US-5.3 #2 | S41 | I, S | U5 | Pronto |
| US-5.3 #3 | S41 | I, S | U5 | Pronto |

### E6. Consulta (U6, U7)

| Critério | Cenário | Camadas | Unidade | Situação |
|---|---|---|---|---|
| US-6.1 #1 | S42 | E | U6, U7 | Pronto |
| US-6.1 #2 | S42 | E, S | U6, U7 | Pronto |
| US-6.1 #3 | S42 | S | U6 | Pronto |
| US-6.1 #4 | S42 | A, S | U6 | Pronto |
| US-6.1 #5 | S42 | E | U7 | Pronto |
| US-6.2 #1 | S43 | I, E | U6, U7 | Pronto |
| US-6.2 #2 | S43 | I | U6 | Pronto |
| US-6.3 #1 | S44 | I, E | U6, U7 | Pronto |
| US-6.3 #2 | S44 | I, E | U6, U7 | Pronto |
| US-6.3 #3 | S44 | I, E | U6, U7 | Pronto |
| US-6.4 #1 | S45 | I, E | U6, U7 | Pronto |
| US-6.4 #2 | S45 | I, S | U6 | Pronto |
| US-6.4 #3 | S45 | I, E | U6, U7 | Pronto |
| US-6.5 #1 | S46 | E | U7 | Pronto |
| US-6.5 #2 | S46 | E | U7 | Pronto |
| US-6.6 #1 | S47 | A, S | U6 | Pronto (ressalva NP-03) |
| US-6.6 #2 | S47 | A | U6 | Pronto |
| US-6.6 #3 | S47 | I | U6 | Pronto |

## 4. Resumo da matriz

| Item | Quantidade |
|---|---|
| Critérios | 97 |
| Prontos | 91 |
| Bloqueados por decisão em aberto | 5 (US-2.4 #4, US-2.7 #2, US-3.3 #1, US-3.3 #2, US-4.7 #3) |
| Parciais | 1 (US-5.1 #3) |
| Critérios sem cenário | 0 |

A contagem é conferida por script (`ac:coverage`), que lê `stories.md` e compara com os resultados. Ver `test-plan.md`, seção 6.

## 5. Propriedades (PBT) ligadas aos cenários

| Propriedade (`requirements.md`, seção 8) | Cenários | Regra PBT |
|---|---|---|
| `splitInstallments`: soma igual ao total, diferença só na primeira | S33 | PBT-03 |
| `allocateReversal`: invariante e oráculo | S16, S17, S34 | PBT-03, PBT-05 |
| Ciclo: toda data pertence a exatamente um ciclo | S29, S30, S31 | PBT-03 |
| Fechamento: sempre vencimento menos o parâmetro | S32 | PBT-03 |
| Aplicação de evento idempotente | S13, S14, S20 a S23 | PBT-04 |
| Ordem de chegada comutativa | S09, S10, S25, S26 | PBT-03 |
| Job de fechamento idempotente | S41 | PBT-04 |
| Modelo stateful do ledger e das faturas | S15, S35, S36, S38 | PBT-06 |
| Round-trip do evento Stark | S05, S08 | PBT-02 |

Cada propriedade fica em `*.property.test.ts`, com um teste de exemplo em arquivo separado (PBT-10). Os testes de propriedade carregam o mesmo rótulo de critério do cenário que generalizam.

## 6. Pontos novos a confirmar

Estes pontos apareceram ao montar os cenários e não estão em `requirements.md`.

| ID | Ponto | Efeito nos testes | Onde resolver |
|---|---|---|---|
| NP-01 | Um lançamento `approved` que passa a `canceled` ainda conta no total da fatura? A US-2.5 diz só que não há crédito novo | Total esperado do S20 | Functional Design da U3 |
| NP-02 | "Fatura aberta atual" (US-4.5 #2) é a fatura aberta mais antiga ou a do ciclo da data de hoje? Se for pelo relógio, os cenários S36 e S37 dependem da data real do ambiente | Os cenários do ambiente `dev` só são reproduzíveis se "atual" não depender do relógio | Functional Design da U3 |
| NP-03 | O `401` do JWT authorizer do API Gateway não segue `application/problem+json`, e até onde sei a HTTP API não permite personalizar essa resposta. US-6.6 #1 diz "qualquer erro da API" | O S47 exclui o `401` do gateway, ou a história é ajustada | U6 |
| NP-04 | O tamanho de página padrão e o parâmetro de limite (`limit`) não estão definidos | S28, S43, S45 usam limite pequeno e adaptam | Functional Design da U6 |
| NP-05 | Como os testes do ambiente obtêm um JWT. A Hosted UI não serve para código. Opção: cliente de app do Cognito só no `dev`, com o fluxo `USER_PASSWORD_AUTH`, e a senha no Secrets Manager | S42, S44 a S47 | Infrastructure Design da U6 |
