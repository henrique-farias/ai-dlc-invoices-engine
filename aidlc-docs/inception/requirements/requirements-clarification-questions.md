# Perguntas de Esclarecimento de Requisitos

Li as respostas de `requirement-verification-questions.md` e o `tech-env.md`. As perguntas 2, 3, 4, 6, 7 e 11, deixadas em branco, ficam resolvidas pelo `tech-env.md`:

| Pergunta | Resolução (fonte: `tech-env.md`) |
|---|---|
| Q2 Linguagem | TypeScript 5.x strict, Node.js 22 LTS, pnpm |
| Q3 Arquitetura | Serverless: API Gateway HTTP API + Lambda + SQS (com DLQ) + EventBridge Scheduler + Aurora Serverless v2 PostgreSQL (Data API) |
| Q4 IaC | AWS CDK (TypeScript) |
| Q6 Payload | Webhook Stark Infra, subscription `issuing-purchase`, valores em centavos (`issuerAmount`) |
| Q7 Autenticação do webhook | Header `Digital-Signature` verificado com a chave pública da Stark (SSM). Inválida retorna 401 |
| Q11 Divisão de parcelas | Diferença de centavos na primeira parcela (equivale à opção A) |

Abaixo estão 1 contradição por pergunta e as lacunas que ainda impedem o `requirements.md`. Preencha a letra após cada `[Answer]:`.

---

## Contradição 1: Chave de idempotência (Q9 vs `tech-env.md`)
Na Q9 você respondeu `<provider>+<endToEndId>`. O `tech-env.md` diz que `endToEndId` **não** pode ser chave, porque se repete em autorizações incrementais, e define `log.id` com constraint `UNIQUE`. Com `endToEndId`, uma autorização incremental legítima seria descartada como duplicada.

### Clarification Question 1
Qual deve ser a chave de idempotência?

A) `log.id` do evento, com `UNIQUE` no ledger (como no `tech-env.md`). O `endToEndId` serve só para ligar eventos da mesma compra.

B) `provider` + `log.id`. Igual à A, mas já prevê outros emissores além da Stark no futuro.

C) `provider` + `endToEndId`, como você respondeu. Aceito que autorizações incrementais sejam tratadas como duplicadas e o `tech-env.md` será atualizado.

X) Other (please describe after [Answer]: tag below)

[Answer]: B

---

## Contradição 2: Simulação dos webhooks (Q19 vs `tech-env.md`)
Na Q19 você escolheu somente script de linha de comando. O `tech-env.md` prevê um endpoint separado de simulação, ativo só fora de produção, que assina o payload com uma chave de teste.

### Clarification Question 2
Como será a simulação?

A) Somente script de linha de comando. O script assina o payload com uma chave de teste e envia ao endpoint real `POST /v1/webhooks/stark`. O ambiente de teste usa a chave pública de teste correspondente no SSM. Não existe endpoint de simulação.

B) Script de linha de comando mais o endpoint de simulação do `tech-env.md` (só fora de produção).

C) Somente o endpoint de simulação, sem script.

X) Other (please describe after [Answer]: tag below)

[Answer]: B

---

## Contradição 3: Nível de testes (Q20 vs `tech-env.md`)
Na Q20 você escolheu testes unitários e um teste de integração. O `tech-env.md` também prevê Playwright (E2E do critério "até 3 cliques") e testes de contrato dos payloads da Stark. Como você optou por Property-Based Testing (completo), os testes de propriedade (fast-check com Vitest) entram nos dois casos.

### Clarification Question 3
Qual escopo de testes vale?

A) Escopo da Q20: unitários, um teste de integração ponta a ponta (Testcontainers PostgreSQL) e testes de propriedade. Sem Playwright. Os gates de cobertura do `tech-env.md` (80% geral, 100% em ciclo e parcelas) continuam.

B) Escopo completo do `tech-env.md`: A mais Playwright e testes de contrato.

C) Escopo da A mais testes de contrato (payloads de exemplo da Stark contra o schema Zod), sem Playwright.

X) Other (please describe after [Answer]: tag below)

[Answer]: B

---

## Contradição 4: Extensão de segurança desligada (Security Extensions = B vs `tech-env.md`)
Você desativou a extensão Security Baseline, mas o `tech-env.md` tem uma seção "Security Basics" detalhada (assinatura do webhook, Cognito, KMS, IAM mínimo, LGPD, sem dados pessoais em log).

### Clarification Question 4
Como tratar a segurança?

A) Extensão desligada, mas os itens de "Security Basics" do `tech-env.md` viram requisitos normais do projeto (sem verificação bloqueante por regra da extensão).

B) Ligar a extensão Security Baseline. Suas regras passam a ser restrições bloqueantes, além dos itens do `tech-env.md`.

C) Extensão desligada e só os itens obrigatórios de funcionamento (assinatura do webhook e Cognito). O resto de "Security Basics" fica como recomendação.

X) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Ambiguidade 1: Data de captura (regra de ciclo)
A Q10 define o ciclo pela data de captura, mas o payload da Stark tem duas datas: `log.created` (momento do evento `approved`) e `purchase.created` (momento da compra/autorização). A regra muda a fatura em compras perto do fechamento.

### Clarification Question 5
Qual data define a "data de captura" para o ciclo, no fuso `America/Sao_Paulo`?

A) `log.created` do evento `approved` que gera o lançamento.

B) `purchase.created`.

X) Other (please describe after [Answer]: tag below)

[Answer]: B

---

## Ambiguidade 2: Onde entra o crédito de um estorno parcelado
O `tech-env.md` define que o estorno é descontado da última parcela para a primeira. Falta dizer em qual fatura cada crédito é lançado, principalmente quando algumas parcelas já estão em faturas fechadas.

### Clarification Question 6
Onde os créditos de estorno e de `voided` são lançados?

A) Cada crédito vai para a mesma fatura da parcela que ele abate. Se essa fatura já estiver fechada, o crédito vai para a fatura aberta atual, com a data original.

B) Um único lançamento de crédito, na fatura aberta no momento do evento, com o valor total estornado.

X) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Ambiguidade 3: Estorno pendente que nunca encontra a compra (Q8 = B)
Na Q8 você escolheu guardar o estorno como pendente até a compra chegar. Falta definir o que acontece se a compra nunca chegar.

### Clarification Question 7
Qual o comportamento para estornos pendentes sem compra correspondente?

A) Ficam pendentes sem prazo, e o analista consegue listá-los. (Simples para o workshop.)

B) Expiram após um prazo configurável (padrão 7 dias), vão para um estado "requer análise" e ficam visíveis ao analista.

C) Ficam pendentes e, após um prazo configurável (padrão 7 dias), o evento vai para a DLQ.

X) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Premissas que assumirei (sem pergunta; corrija se discordar)
- O fechamento é calculado como vencimento menos 7 dias, usando `date-fns`. Para vencimento no dia 5, o fechamento cai no fim do mês anterior (dia 28, 29, 30 ou 31, conforme o mês).
- A parcela 1 entra na fatura do ciclo da data de captura. A parcela N entra na N-ésima fatura seguinte.
- Cartões (`cardId`) e clientes são criados por seed, com o mapeamento cartão para cliente e o dia de vencimento. Evento de cartão desconhecido vai para a DLQ.
- Usuários analistas do Cognito são criados manualmente ou por seed. A tela não tem cadastro de usuários.
- A meta de latência é de até 60 segundos entre o webhook e o lançamento visível (Q16 = C). Isso fecha o "TBD" de desempenho.
- Volume de workshop, sem requisito de escala (Q17 = A). Os testes de carga ficam fora do escopo.
- O `fast-check` será a biblioteca de Property-Based Testing, integrada ao Vitest (regra PBT-09).
