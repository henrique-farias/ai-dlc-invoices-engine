# User Stories

Fontes: `requirements.md`, `personas.md` e `plans/story-generation-plan.md`.

**Estrutura:** épicos por jornada (E1 a E6), com histórias por funcionalidade. Granularidade mista: histórias médias no fluxo comum e pequenas nas regras de borda.
**Formato:** "Como... quero... para...", com critérios de aceite em Dado/Quando/Então.
**Referências:** cada história lista os RF e RNF que cobre e, nas regras de negócio, a propriedade de teste candidata (PBT-01, `requirements.md` seção 8). O detalhamento das propriedades fica no Functional Design.
**Sem prioridade:** a ordem de entrega é definida no Units Generation.
**Fora das histórias (decisão Q7 = B):** infraestrutura, CDK, CI/CD, seed e simulação (RF-70 a RF-73). Ver seção "Cobertura".

Convenções dos exemplos: vencimento dia 10, fechamento 7 dias antes (dia 3). A fatura com vencimento em 10/jan cobre de 04/dez a 03/jan, inclusive. Valores em centavos no sistema e em reais nos exemplos.

---

## E1. Ingestão segura de eventos do emissor

### US-1.1 Receber webhook assinado
**Persona:** P3 Emissor
**Requisitos:** RF-01, RF-02, RF-03, RNF-SEG-01
**Propriedade candidata:** nenhuma (verificação de assinatura testada por exemplo e por contrato)

Como emissor, quero enviar um evento assinado ao motor, para que ele seja aceito sem eu precisar reenviá-lo.

**Critérios de aceite**
1. **Dado** um corpo de evento com `Digital-Signature` válida para o corpo bruto, **quando** o emissor faz `POST /v1/webhooks/stark`, **então** a resposta é `200` e o corpo bruto é colocado na fila.
2. **Dado** um evento sem o header `Digital-Signature`, **quando** o emissor envia o `POST`, **então** a resposta é `401` em `application/problem+json` e nada vai para a fila.
3. **Dado** um evento com assinatura inválida, **quando** o emissor envia o `POST`, **então** a resposta é `401` e nada vai para a fila.
4. **Dado** um corpo com assinatura válida e fora do schema esperado, **quando** o emissor envia o `POST`, **então** a resposta é `200` e o corpo é enfileirado, pois a validação de schema é do consumidor.

### US-1.2 Validar o evento no consumidor e encaminhar inválidos para a DLQ
**Persona:** P2 Operador, P3 Emissor
**Requisitos:** RF-04, RF-06, RNF-SEG-04, RNF-CON-01, RNF-CON-02
**Propriedade candidata:** round-trip de parse e serialização do evento Stark

Como operador, quero que eventos inválidos ou de cartão desconhecido sigam para a DLQ sem bloquear o resto do lote, para investigar o problema sem perder os eventos bons.

**Critérios de aceite**
1. **Dado** um lote com um evento válido e um fora do schema Zod, **quando** o consumidor processa o lote, **então** o evento válido é aplicado e só o inválido é reportado em `batchItemFailures`.
2. **Dado** um evento reportado como falha, **quando** as retentativas da fila se esgotam, **então** a mensagem fica na DLQ com o corpo original.
3. **Dado** um evento com `cardId` sem cliente cadastrado, **quando** o consumidor o processa, **então** ele é reportado como falha e acaba na DLQ.
4. **Dado** qualquer falha de processamento, **quando** o consumidor registra o erro, **então** o log contém o `messageId` e o nome do erro, e não contém `holderName` nem o payload.

### US-1.3 Processar o lote em ordem de criação
**Persona:** P3 Emissor
**Requisitos:** RF-05
**Propriedade candidata:** comutatividade de ordem de chegada (ver US-3.2)

Como emissor, quero que os eventos do mesmo lote sejam processados por `log.created`, para que a compra seja registrada antes do estorno quando chegarem juntos.

**Critérios de aceite**
1. **Dado** um lote com `reversed` (`log.created` posterior) antes de `approved` na lista, **quando** o consumidor processa o lote, **então** o `approved` é aplicado primeiro e o estorno é aplicado em seguida, sem passar por pendência.
2. **Dado** eventos com o mesmo `log.created`, **quando** o consumidor os processa, **então** o resultado final no ledger não depende da posição deles na lista.

---

## E2. Registro no ledger

### US-2.1 Registrar compra à vista como débito
**Persona:** P3 Emissor
**Requisitos:** RF-13, RF-14, RF-15, RF-20, RNF-DES-01, RNF-SEG-07
**Propriedade candidata:** modelo stateful do ledger

Como emissor, quero que um evento `approved` gere um lançamento de débito, para que a compra apareça na fatura do cliente.

**Critérios de aceite**
1. **Dado** um `approved` de `issuerAmount` 15000 com `installmentCount` 1 e `cardId` de um cliente cadastrado, **quando** o consumidor o aplica, **então** existe um lançamento de débito de 15000 centavos.
2. **Dado** esse lançamento, **quando** ele é consultado, **então** guarda `log.id`, `purchase.id`, `endToEndId`, `cardId`, `cardEnding`, tipo, valor, parcela 1 de 1, data de captura, fatura, status e a regra de ciclo aplicada.
3. **Dado** um evento com `merchantAmount` e `issuerAmount` diferentes, **quando** o lançamento é criado, **então** o valor usado é `issuerAmount`.
4. **Dado** um evento com `holderName`, **quando** o lançamento é criado, **então** `holderName` e o payload completo não são persistidos nem registrados em log.
5. **Dado** um webhook recebido no instante T, **quando** o evento é válido, **então** o lançamento fica visível na fatura em até 60 segundos após T.

### US-2.2 Tratar reentrega sem duplicar
**Persona:** P3 Emissor
**Requisitos:** RF-10, RF-11, RF-12, RNF-CON-02
**Propriedade candidata:** idempotência de aplicação de evento

Como emissor, quero reenviar um evento sem criar lançamento duplicado, para que as retentativas da Stark e da fila sejam seguras.

**Critérios de aceite**
1. **Dado** um evento já aplicado, **quando** o mesmo `provider` (`stark`) e `log.id` chegam de novo, **então** o ledger permanece igual e o evento é tratado como sucesso, sem ir para a DLQ.
2. **Dado** dois eventos com o mesmo `endToEndId` e `log.id` diferentes, **quando** ambos são aplicados, **então** cada um gera seus efeitos (ver US-2.3).
3. **Dado** duas entregas simultâneas do mesmo `log.id`, **quando** ambas são processadas, **então** a constraint `UNIQUE` garante um único conjunto de efeitos e a perdedora termina com sucesso.

### US-2.3 Aceitar autorizações incrementais
**Persona:** P3 Emissor
**Requisitos:** RF-12
**Propriedade candidata:** modelo stateful do ledger

Como emissor, quero enviar autorizações incrementais com o mesmo `endToEndId`, para que cada uma vire um lançamento separado.

**Critérios de aceite**
1. **Dado** um `approved` de 10000 e outro de 2500 com o mesmo `endToEndId` e `log.id` distintos, **quando** ambos são aplicados, **então** existem dois lançamentos de débito (10000 e 2500).
2. **Dado** esses lançamentos, **quando** a fatura é totalizada, **então** a soma dos dois entra no total.

### US-2.4 Registrar estorno como crédito
**Persona:** P3 Emissor
**Requisitos:** RF-21, RF-36
**Propriedade candidata:** invariante de alocação de estorno (`allocateReversal`) e oracle

Como emissor, quero que `reversed` e `voided` gerem crédito, para que o valor estornado abata a fatura do cliente.

**Critérios de aceite**
1. **Dado** uma compra à vista de 15000 já registrada, **quando** chega um `reversed` de 5000 para a mesma compra, **então** é criado um lançamento de crédito de 5000.
2. **Dado** a mesma compra, **quando** chega um `voided` de 15000, **então** é criado um crédito de 15000.
3. **Dado** uma compra de 15000 com créditos já aplicados de 5000, **quando** chega um estorno de 12000, **então** o evento é rejeitado como inválido, nenhum crédito é criado e a mensagem segue para a DLQ.
4. **Dado** um estorno de valor 0, **quando** é aplicado, **então** o resultado é o definido no Functional Design. Ver item em aberto IA-03.

### US-2.5 Atualizar status por `canceled` e `confirmed`
**Persona:** P3 Emissor
**Requisitos:** RF-22, RF-23
**Propriedade candidata:** idempotência de aplicação de evento

Como emissor, quero que `canceled` e `confirmed` só mudem o status do lançamento, para que o total da fatura não seja afetado por esses eventos.

**Critérios de aceite**
1. **Dado** um lançamento `approved`, **quando** chega `canceled` para a compra, **então** o status do lançamento muda e nenhum crédito é criado.
2. **Dado** um lançamento `approved`, **quando** chega `confirmed`, **então** o status é atualizado e nenhum lançamento novo é criado.
3. **Dado** que o evento foi aplicado, **quando** ele chega de novo, **então** o estado permanece igual.

### US-2.6 Ignorar `denied` e `updated` registrando o processamento
**Persona:** P3 Emissor
**Requisitos:** RF-24
**Propriedade candidata:** idempotência de aplicação de evento

Como emissor, quero que `denied` e `updated` sejam aceitos sem efeito financeiro, para que a reentrega deles também seja idempotente.

**Critérios de aceite**
1. **Dado** um evento `denied`, **quando** o consumidor o aplica, **então** nenhum lançamento é criado e o `log.id` fica registrado como processado.
2. **Dado** um evento `updated`, **quando** ele chega, **então** o mesmo vale.
3. **Dado** um `denied` já registrado, **quando** ele chega de novo, **então** é tratado como sucesso.

### US-2.7 Aceitar valores negativos do lojista
**Persona:** P3 Emissor
**Requisitos:** RF-25
**Propriedade candidata:** invariante de soma da fatura

Como emissor, quero enviar eventos com valor negativo (crédito do lojista), para que eles não sejam rejeitados.

**Critérios de aceite**
1. **Dado** um evento com valor negativo, **quando** o consumidor o valida, **então** ele passa na validação sem erro.
2. **Dado** esse evento aplicado, **quando** a fatura é totalizada, **então** o efeito no total segue a regra definida no Functional Design. Ver item em aberto IA-03.

---

## E3. Eventos fora de ordem

### US-3.1 Guardar estorno que chegou antes da compra
**Persona:** P3 Emissor
**Requisitos:** RF-26, RNF-CON-02
**Propriedade candidata:** comutatividade de ordem de chegada

Como emissor, quero que um estorno sem compra correspondente fique guardado, para não ser perdido nem ir para a DLQ.

**Critérios de aceite**
1. **Dado** que não existe compra `approved` para o `purchase.id`, **quando** chega um `reversed`, **então** o estorno fica como pendente e nenhum crédito é criado.
2. **Dado** um estorno pendente, **quando** passa qualquer período de tempo, **então** ele não expira.
3. **Dado** um estorno pendente, **quando** o mesmo evento chega de novo, **então** continua um único pendente.

### US-3.2 Aplicar pendentes quando a compra chega
**Persona:** P3 Emissor
**Requisitos:** RF-27, RNF-CON-02
**Propriedade candidata:** comutatividade de ordem de chegada

Como emissor, quero que os estornos pendentes sejam aplicados quando a compra chegar, para que o ledger final seja o mesmo em qualquer ordem de chegada.

**Critérios de aceite**
1. **Dado** um estorno pendente de 5000 e uma compra de 15000 que chega depois, **quando** o `approved` é aplicado, **então** existem o débito de 15000 e o crédito de 5000, e o pendente deixa de aparecer na lista.
2. **Dado** a mesma compra e o mesmo estorno, **quando** chegam em ordem inversa, **então** o ledger final é igual.
3. **Dado** que o `approved` foi aplicado e os pendentes resolvidos, **quando** o `approved` é reentregue, **então** nenhum lançamento é duplicado.

### US-3.3 Tratar `canceled` e `confirmed` antes do `approved`
**Persona:** P3 Emissor
**Requisitos:** RF-29
**Propriedade candidata:** comutatividade de ordem de chegada
**Observação:** premissa a confirmar no Functional Design (IA-04).

Como emissor, quero que `canceled` e `confirmed` que chegam antes da compra sejam guardados como pendentes, para que o status final seja correto.

**Critérios de aceite**
1. **Dado** que não existe compra para o `purchase.id`, **quando** chega um `canceled` ou `confirmed`, **então** o evento fica pendente.
2. **Dado** esse pendente, **quando** o `approved` chega, **então** o status do lançamento reflete o evento pendente.

### US-3.4 Listar estornos pendentes
**Persona:** P1 Marina
**Requisitos:** RF-28, RF-51, RF-63
**Propriedade candidata:** nenhuma

Como analista, quero listar os estornos que ainda não têm compra, para saber o que está aguardando e investigar atrasos.

**Critérios de aceite**
1. **Dado** estornos pendentes, **quando** a analista abre a lista de pendentes na tela, **então** vê cada estorno com `purchase.id`, `cardEnding`, valor e data do evento.
2. **Dado** um pendente cuja compra chegou, **quando** a analista recarrega a lista, **então** ele não aparece mais.
3. **Dado** muitos pendentes, **quando** a lista é consultada pela API, **então** ela é paginada por cursor.

---

## E4. Ciclos, faturas e parcelas

### US-4.1 Alocar a compra na fatura do ciclo correto
**Persona:** P3 Emissor, P1 Marina
**Requisitos:** RF-30, RF-32
**Propriedade candidata:** invariante de ciclo (toda data pertence a exatamente um ciclo)

Como analista, quero que cada compra caia na fatura do ciclo da sua data de captura, para conferir o total esperado.

**Critérios de aceite**
1. **Dado** um cliente com vencimento dia 10, **quando** a compra tem captura em 20/dez, **então** ela entra na fatura com vencimento em 10/jan.
2. **Dado** o mesmo cliente, **quando** a compra tem captura em 03/jan (dia do fechamento), **então** ela entra na fatura de 10/jan.
3. **Dado** o mesmo cliente, **quando** a compra tem captura em 04/jan, **então** ela entra na fatura de 10/fev.
4. **Dado** `purchase.created` em UTC, **quando** a data de captura é calculada, **então** ela é convertida para `America/Sao_Paulo`. Por exemplo, `2027-01-04T01:30:00Z` vira 03/jan às 22:30 e entra na fatura de 10/jan.
5. **Dado** um ciclo sem lançamentos, **quando** o cliente é consultado, **então** não existe fatura para esse ciclo.
6. **Dado** o primeiro lançamento de um ciclo, **quando** ele é aplicado, **então** a fatura do ciclo é criada.

### US-4.2 Calcular fechamento e vencimento
**Persona:** P1 Marina
**Requisitos:** RF-31
**Propriedade candidata:** invariante de fechamento (sempre 7 dias antes do vencimento)
**Observação:** para vencimento dia 5, vencimento menos 7 dias dá fechamento entre os dias 26 e 29 do mês anterior. O cenário 12 de `requirements.md` foi corrigido para refletir isso.

Como analista, quero que o fechamento ocorra 7 dias antes do vencimento, para saber a data de corte de cada fatura.

**Critérios de aceite**
1. **Dado** vencimento escolhido entre 5, 10, 15, 20 e 25, **quando** o cliente é cadastrado, **então** qualquer outro dia é rejeitado.
2. **Dado** vencimento dia 10 em janeiro, **quando** o fechamento é calculado, **então** a data é 03/jan.
3. **Dado** vencimento dia 5 em março de um ano não bissexto, **quando** o fechamento é calculado, **então** a data é 26/fev. Em ano bissexto, 27/fev.
4. **Dado** vencimento dia 5 em janeiro, **quando** o fechamento é calculado, **então** a data é 29/dez.
5. **Dado** o parâmetro global de dias antes do vencimento, **quando** o valor é alterado, **então** o cálculo usa o novo valor sem mudar o código.

### US-4.3 Parcelar a compra
**Persona:** P3 Emissor, P1 Marina
**Requisitos:** RF-20, RF-33
**Propriedade candidata:** invariante de `splitInstallments` (soma igual ao total, diferença só na primeira)
**Observação:** o formato de `installmentCount` no payload real está em aberto (IA-01).

Como analista, quero que a compra parcelada gere uma parcela por fatura, para que cada fatura mostre só sua parcela.

**Critérios de aceite**
1. **Dado** um `approved` de 10000 com `installmentCount` 3, **quando** é aplicado, **então** surgem 3 débitos de 3334, 3333 e 3333.
2. **Dado** essas parcelas e captura em 20/dez com vencimento dia 10, **quando** são alocadas, **então** a parcela 1 entra na fatura de 10/jan, a 2 na de 10/fev e a 3 na de 10/mar.
3. **Dado** cada parcela, **quando** é consultada, **então** guarda a data de captura original da compra e o número da parcela com o total (por exemplo, 2 de 3).
4. **Dado** `installmentCount` ausente, **quando** o evento é validado, **então** o valor padrão é 1.
5. **Dado** `installmentCount` 0 ou negativo, **quando** o evento é validado, **então** ele é rejeitado e segue para a DLQ.

### US-4.4 Descontar estorno parcial da última parcela para a primeira
**Persona:** P3 Emissor
**Requisitos:** RF-21, RF-34
**Propriedade candidata:** invariante e oracle de `allocateReversal`

Como emissor, quero que o estorno parcial de compra parcelada abata as últimas parcelas primeiro, para seguir a regra do negócio.

**Critérios de aceite**
1. **Dado** parcelas de 3334, 3333 e 3333, **quando** chega um estorno de 4000, **então** os créditos são 0, 667 e 3333 (da parcela 1 para a 3).
2. **Dado** um estorno igual ao total, **quando** é aplicado, **então** cada parcela recebe crédito igual ao seu valor.
3. **Dado** qualquer estorno aplicado, **quando** os créditos são somados, **então** a soma é igual ao valor do estorno e nenhum crédito excede sua parcela.

### US-4.5 Creditar na fatura aberta quando a fatura da parcela já fechou
**Persona:** P3 Emissor, P1 Marina
**Requisitos:** RF-35
**Propriedade candidata:** modelo stateful do ledger e das faturas

Como analista, quero que o crédito de uma parcela já faturada vá para a fatura aberta atual, para não alterar uma fatura fechada.

**Critérios de aceite**
1. **Dado** que a fatura da parcela está aberta, **quando** chega o estorno, **então** o crédito entra nessa fatura.
2. **Dado** que a fatura da parcela já está fechada, **quando** chega o estorno, **então** o crédito entra na fatura aberta atual e mantém a data de captura original.
3. **Dado** uma fatura fechada, **quando** o estorno é aplicado, **então** o total dela não muda.

### US-4.6 Tratar lançamento que chega depois do fechamento
**Persona:** P3 Emissor
**Requisitos:** RF-38
**Propriedade candidata:** invariante de ciclo

Como emissor, quero que um lançamento atrasado entre na próxima fatura aberta, para que faturas fechadas permaneçam estáveis.

**Critérios de aceite**
1. **Dado** uma compra com captura em 02/jan e fatura de 10/jan já fechada, **quando** o evento chega em 05/jan, **então** o lançamento entra na fatura aberta seguinte (10/fev).
2. **Dado** esse lançamento, **quando** é consultado, **então** a data de captura continua 02/jan e a regra de ciclo aplicada indica o deslocamento.

### US-4.7 Calcular o total da fatura de forma independente
**Persona:** P1 Marina
**Requisitos:** RF-37, RF-39
**Propriedade candidata:** modelo stateful (soma de débitos menos créditos)
**Observação:** o tratamento de total negativo está em aberto (IA-05).

Como analista, quero que o total seja a soma dos débitos menos os créditos da própria fatura, para conferir sem depender de faturas anteriores.

**Critérios de aceite**
1. **Dado** débitos de 10000 e 2500 e crédito de 3000, **quando** o total é calculado, **então** é 9500.
2. **Dado** uma fatura anterior com total em aberto, **quando** a fatura seguinte é calculada, **então** ela não carrega saldo anterior.
3. **Dado** créditos maiores que débitos, **quando** o total é calculado, **então** o resultado segue a regra definida no Functional Design (IA-05).

---

## E5. Fechamento de faturas

### US-5.1 Fechar faturas por agendamento diário
**Persona:** P2 Rafael
**Requisitos:** RF-40, RF-41, RF-43
**Propriedade candidata:** idempotência do job (ver US-5.3)
**Observação:** o horário exato do agendamento está em aberto (IA-06).

Como operador, quero que o job feche as faturas vencidas todo dia, para que o fechamento não dependa de ação manual.

**Critérios de aceite**
1. **Dado** faturas abertas com data de fechamento menor ou igual à data de referência, **quando** o job roda, **então** elas passam a fechadas e têm o total calculado.
2. **Dado** uma fatura com data de fechamento posterior à data de referência, **quando** o job roda, **então** ela permanece aberta.
3. **Dado** uma compra no próprio dia de fechamento, **quando** o job roda no horário agendado, **então** a compra já está incluída no total.
4. **Dado** que o job fecha uma fatura, **quando** ele termina, **então** nenhuma notificação é enviada ao cliente.

### US-5.2 Fechar manualmente com data de referência
**Persona:** P2 Rafael
**Requisitos:** RF-40
**Propriedade candidata:** idempotência do job (ver US-5.3)

Como operador, quero invocar o job com uma data de referência, para reprocessar um fechamento ou testar um cenário.

**Critérios de aceite**
1. **Dado** uma data de referência informada, **quando** o job é invocado, **então** fecha as faturas com fechamento até essa data.
2. **Dado** uma data de referência inválida, **quando** o job é invocado, **então** retorna um erro claro e não altera nenhuma fatura.

### US-5.3 Garantir fechamento idempotente
**Persona:** P2 Rafael
**Requisitos:** RF-42
**Propriedade candidata:** idempotência do job de fechamento

Como operador, quero reexecutar o job sem efeitos colaterais, para recuperar de falhas com segurança.

**Critérios de aceite**
1. **Dado** que o job rodou para a data D, **quando** ele roda de novo para D, **então** o estado de faturas e totais é idêntico.
2. **Dado** uma fatura já fechada, **quando** o job roda de novo, **então** o total e a data de fechamento não mudam.
3. **Dado** duas execuções simultâneas do job para a mesma data, **quando** ambas terminam, **então** cada fatura foi fechada uma única vez.

---

## E6. Consulta pelo analista

### US-6.1 Entrar com Cognito
**Persona:** P1 Marina
**Requisitos:** RF-52, RF-60, RF-64, RNF-SEG-02, RNF-USA-01
**Propriedade candidata:** nenhuma

Como analista, quero entrar pela tela de login do Cognito, para acessar os dados com segurança.

**Critérios de aceite**
1. **Dado** uma analista sem sessão, **quando** ela abre a tela, **então** é redirecionada para a Hosted UI do Cognito.
2. **Dado** o login concluído, **quando** a tela chama a API, **então** envia o JWT e a API responde `200`.
3. **Dado** uma chamada à API sem JWT ou com JWT inválido, **quando** ela chega ao API Gateway, **então** a resposta é `401`.
4. **Dado** o perfil de analista, **quando** ela tenta alterar dados pela API, **então** a operação não existe. A API de consulta é somente leitura.
5. **Dado** a interface, **quando** ela é exibida, **então** os textos estão em português (Brasil).

### US-6.2 Listar clientes
**Persona:** P1 Marina
**Requisitos:** RF-51, RF-62
**Propriedade candidata:** nenhuma

Como analista, quero ver a lista de clientes, para escolher de quem consultar as faturas.

**Critérios de aceite**
1. **Dado** clientes cadastrados por seed, **quando** a analista abre a lista, **então** vê cada cliente com nome e dia de vencimento.
2. **Dado** muitos clientes, **quando** a lista é consultada, **então** ela é paginada por cursor.

### US-6.3 Ver as faturas de um cliente
**Persona:** P1 Marina
**Requisitos:** RF-51, RF-62
**Propriedade candidata:** modelo stateful (total exibido igual à soma dos lançamentos)

Como analista, quero ver as faturas abertas e fechadas de um cliente, para conferir os totais.

**Critérios de aceite**
1. **Dado** um cliente com faturas, **quando** a analista o abre, **então** vê cada fatura com ciclo, vencimento, status (aberta ou fechada) e total.
2. **Dado** uma fatura aberta, **quando** é exibida, **então** o total reflete os lançamentos atuais.
3. **Dado** um cliente sem faturas, **quando** a analista o abre, **então** a tela indica que não há faturas.

### US-6.4 Ver os lançamentos de uma fatura
**Persona:** P1 Marina
**Requisitos:** RF-14, RF-51, RF-62, RF-50
**Propriedade candidata:** nenhuma

Como analista, quero ver os lançamentos de uma fatura com a regra de ciclo aplicada, para entender por que cada compra caiu ali.

**Critérios de aceite**
1. **Dado** uma fatura, **quando** a analista abre os lançamentos, **então** vê tipo, valor, parcela (por exemplo, 2 de 3), data de captura, `cardEnding`, status e a regra de ciclo aplicada.
2. **Dado** uma fatura com muitos lançamentos, **quando** a lista é consultada, **então** a resposta é paginada por cursor e não ultrapassa 1 MB.
3. **Dado** um lançamento deslocado por ciclo fechado (US-4.5 e US-4.6), **quando** é exibido, **então** a regra de ciclo explica o deslocamento.

### US-6.5 Navegar até os lançamentos em até 3 cliques
**Persona:** P1 Marina
**Requisitos:** RF-61, RNF-TST-03
**Propriedade candidata:** nenhuma

Como analista, quero chegar de um cliente aos lançamentos de uma fatura em poucos cliques, para consultar rápido.

**Critérios de aceite**
1. **Dado** a lista de clientes, **quando** a analista escolhe um cliente e uma fatura, **então** vê os lançamentos em até 3 cliques.
2. **Dado** o fluxo de login e navegação, **quando** o teste E2E do Playwright o executa, **então** o limite de 3 cliques é verificado.

### US-6.6 Receber erros e paginação padronizados
**Persona:** P1 Marina
**Requisitos:** RF-50
**Propriedade candidata:** nenhuma

Como analista, quero que a API responda erros e listas de modo consistente, para que a tela os trate sem casos especiais.

**Critérios de aceite**
1. **Dado** qualquer erro da API, **quando** a resposta é enviada, **então** usa `application/problem+json` (RFC 9457).
2. **Dado** qualquer rota de consulta, **quando** ela é chamada, **então** usa o prefixo `/v1`, URLs em kebab-case e plural e campos em camelCase.
3. **Dado** uma lista, **quando** há mais itens, **então** a resposta traz o cursor da próxima página.

---

## Cobertura

### Requisitos funcionais

| Requisito | Histórias |
|---|---|
| RF-01, RF-02, RF-03 | US-1.1 |
| RF-04, RF-06 | US-1.2 |
| RF-05 | US-1.3 |
| RF-10, RF-11 | US-2.2 |
| RF-12 | US-2.2, US-2.3 |
| RF-13, RF-14, RF-15 | US-2.1 (RF-14 também em US-6.4) |
| RF-20 | US-2.1, US-4.3 |
| RF-21 | US-2.4, US-4.4 |
| RF-22, RF-23 | US-2.5 |
| RF-24 | US-2.6 |
| RF-25 | US-2.7 |
| RF-26 | US-3.1 |
| RF-27 | US-3.2 |
| RF-28 | US-3.4 |
| RF-29 | US-3.3 |
| RF-30, RF-32 | US-4.1 |
| RF-31 | US-4.2 |
| RF-33 | US-4.3 |
| RF-34 | US-4.4 |
| RF-35 | US-4.5 |
| RF-36 | US-2.4 |
| RF-37, RF-39 | US-4.7 |
| RF-38 | US-4.6 |
| RF-40 | US-5.1, US-5.2 |
| RF-41, RF-43 | US-5.1 |
| RF-42 | US-5.3 |
| RF-50 | US-6.4, US-6.6 |
| RF-51 | US-3.4, US-6.2, US-6.3, US-6.4 |
| RF-52 | US-6.1 |
| RF-60 | US-6.1 |
| RF-61 | US-6.5 |
| RF-62 | US-6.2, US-6.3, US-6.4 |
| RF-63 | US-3.4 |
| RF-64 | US-6.1 |
| RF-70 a RF-73 (seed e simulação) | Sem histórias (Q7 = B). Cobertos em Infrastructure Design e Code Generation |

### Requisitos não funcionais com história

| Requisito | Histórias |
|---|---|
| RNF-DES-01 | US-2.1 |
| RNF-SEG-01 | US-1.1 |
| RNF-SEG-02 | US-6.1 |
| RNF-SEG-04 | US-1.2 |
| RNF-SEG-07 | US-2.1 (dados pessoais) |
| RNF-CON-01 | US-1.2 |
| RNF-CON-02 | US-1.2, US-2.2, US-3.1, US-3.2 |
| RNF-USA-01 | US-6.1 |
| RNF-TST-03 | US-6.5 |

Os demais RNF são transversais (RNF-DES-02, RNF-SEG-03, 05, 06 e 08, RNF-CON-03 e 04, RNF-MNT-01 a 05, RNF-TST-01, 02, 04 a 07). Eles serão tratados no NFR Requirements, NFR Design, Infrastructure Design e Code Generation, e não têm história própria.

### Cenários de `requirements.md` (seção 7)

| Cenário | Histórias |
|---|---|
| 1. Compra à vista antes do fechamento | US-4.1 |
| 2. Compra no dia de fechamento | US-4.1 |
| 3. Compra um dia depois do fechamento | US-4.1 |
| 4. Parcelado 3x de R$ 100,00 | US-4.3 |
| 5. Webhook duplicado | US-2.2 |
| 6. Autorização incremental | US-2.3 |
| 7. Estorno parcial parcelado | US-4.4 |
| 8. Estorno de parcela em fatura fechada | US-4.5 |
| 9. Estorno antes da compra | US-3.1, US-3.2 |
| 10. Lançamento depois do fechamento | US-4.6 |
| 11. Job executado duas vezes | US-5.3 |
| 12. Vencimento no dia 5 | US-4.2 |
| 13. Assinatura inválida | US-1.1 |
| 14. Schema inválido ou cartão desconhecido | US-1.2 |

### Propriedades de PBT-01 por história

| Propriedade (seção 8 de `requirements.md`) | Histórias |
|---|---|
| `splitInstallments` | US-4.3 |
| `allocateReversal` (invariante e oracle) | US-2.4, US-4.4 |
| Cálculo de ciclo | US-4.1, US-4.6 |
| Cálculo de fechamento | US-4.2 |
| Idempotência de aplicação de evento | US-2.2, US-2.5, US-2.6 |
| Comutatividade de ordem de chegada | US-1.3, US-3.1, US-3.2, US-3.3 |
| Idempotência do job de fechamento | US-5.1, US-5.2, US-5.3 |
| Modelo stateful do ledger e das faturas | US-2.1, US-2.3, US-2.7, US-4.5, US-4.7, US-6.3 |
| Round-trip do evento Stark | US-1.2 |

## Pontos a confirmar

| ID | Ponto | Onde resolver |
|---|---|---|
| IA-01 | Formato real de `installmentCount` | Functional Design, com payload real ou o script de simulação |
| IA-03 | Origem do valor do estorno parcial e tratamento de estorno de valor 0 e de valores negativos | Functional Design |
| IA-04 | `canceled` e `confirmed` antes do `approved` (US-3.3) | Functional Design |
| IA-05 | Total negativo de fatura (US-4.7) | Functional Design |
| IA-06 | Horário do agendamento diário (US-5.1) | Infrastructure Design |
| ~~Novo~~ | ~~Cenário 12 de `requirements.md` dizia que o fechamento do vencimento dia 5 cai nos dias 28 a 31~~ | Resolvido: `requirements.md` corrigido para dias 26 a 29 (US-4.2) |
