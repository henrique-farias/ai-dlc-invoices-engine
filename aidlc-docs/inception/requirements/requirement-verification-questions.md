# Perguntas de Verificação de Requisitos

Projeto: Motor de faturas de cartão de crédito orientado a eventos (greenfield, AWS).

Preencha a letra escolhida após cada tag `[Answer]:`. Se nenhuma opção servir, escolha a última (Other) e descreva. Avise quando terminar.

Observação: o documento de visão cita `tech-env.md` (stack, padrões e exemplos de código), mas o arquivo não está no workspace. As perguntas 1 a 4 cobrem a stack. Se o arquivo existir, adicione-o ao workspace e indique na Pergunta 1.

---

## Question 1
Qual é a fonte da stack tecnológica?

A) Vou adicionar o `tech-env.md` ao workspace, e ele define a stack (ignore as perguntas 2 a 4)

B) Não há `tech-env.md`; escolho a stack nas perguntas 2 a 4

C) Other (please describe after [Answer]: tag below)

[Answer]: Estamos usando o tech-env.md na raiz

## Question 2
Qual linguagem/runtime do backend?

A) TypeScript (Node.js)

B) Python

C) Java ou Kotlin

D) C# (.NET)

E) Other (please describe after [Answer]: tag below)

[Answer]: 

## Question 3
Qual estilo de arquitetura na AWS?

A) Serverless (API Gateway + Lambda + DynamoDB + EventBridge Scheduler)

B) Serverless com banco relacional (API Gateway + Lambda + Aurora/RDS PostgreSQL)

C) Contêineres (ECS/Fargate + RDS PostgreSQL)

D) Other (please describe after [Answer]: tag below)

[Answer]: 

## Question 4
Qual ferramenta de infraestrutura como código?

A) AWS CDK

B) Terraform

C) AWS SAM

D) Serverless Framework

E) Other (please describe after [Answer]: tag below)

[Answer]: 

## Question 5
Qual stack da tela web de consulta (clientes, faturas, lançamentos)?

A) React (SPA) hospedado em S3 + CloudFront

B) Next.js

C) Outra SPA (Vue, Angular)

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 6
Qual o formato do payload do webhook do emissor (BaaS)?

A) Não há formato real; defino um formato genérico simplificado (evento, id do evento, cartão/cliente, valor, data de captura, parcelas)

B) Existe um formato de um emissor específico; vou fornecer a documentação ou um exemplo de payload

C) Other (please describe after [Answer]: tag below)

[Answer]: 

## Question 7
Como o webhook deve ser autenticado?

A) Sem autenticação (aceitável apenas no workshop)

B) Segredo compartilhado / assinatura HMAC no cabeçalho

C) API key no API Gateway

D) Other (please describe after [Answer]: tag below)

[Answer]: 

## Question 8
Como tratar webhooks fora de ordem? Exemplo: estorno que chega antes da compra original.

A) Registrar o estorno como crédito independente, vinculando à compra pelo id quando ela existir

B) Guardar o estorno como pendente até a compra chegar, e então aplicar

C) Rejeitar o estorno e sinalizar para análise manual

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 9
Qual a chave de idempotência dos eventos?

A) O id único do evento enviado pelo emissor

B) Combinação de tipo de evento + id da transação + número da parcela

C) Other (please describe after [Answer]: tag below)

[Answer]: C. <provider>+<endToEndId>

## Question 10
Como calcular a data de fechamento e o ciclo? Vencimento no dia D, fechamento 7 dias antes. Exemplo: vencimento dia 10, fechamento dia 3.

A) A fatura de vencimento no dia D cobre compras do dia seguinte ao fechamento anterior até o dia de fechamento atual (inclusive)

B) O dia de fechamento pertence à fatura seguinte (compra no dia do fechamento vai para a próxima)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 11
Como dividir o valor de compras parceladas quando não há divisão exata (exemplo: R$ 100,00 em 3x)?

A) Parcelas iguais arredondadas, e a diferença de centavos vai para a primeira parcela

B) Parcelas iguais arredondadas, e a diferença de centavos vai para a última parcela

C) O emissor envia o valor de cada parcela; o motor não divide

D) Other (please describe after [Answer]: tag below)

[Answer]: 

## Question 12
Como as parcelas futuras chegam do emissor?

A) Um único webhook de compra com o número de parcelas; o motor gera todos os lançamentos futuros

B) Um webhook por parcela, a cada mês

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 13
Como os clientes e seus vencimentos (5, 10, 15, 20 ou 25) entram no sistema?

A) Cadastro simples via endpoint/script de seed (dados de teste), sem tela de cadastro

B) Cliente é criado automaticamente no primeiro webhook, com vencimento padrão configurável

C) Cadastro de clientes pela tela web

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 14
Qual o escopo da tela web?

A) Somente leitura: lista de clientes, faturas (aberta/fechada) e lançamentos, com data de captura e regra aplicada

B) Leitura mais ação manual de "rodar fechamento"

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 15
Como a tela web será autenticada?

A) Sem autenticação (workshop)

B) Amazon Cognito

C) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 16
Qual a meta de latência entre a chegada do webhook e o lançamento visível na fatura (critério "TBD" do documento de visão)?

A) Até 5 segundos

B) Até 30 segundos

C) Até 60 segundos

D) Other (please describe after [Answer]: tag below)

[Answer]: C

## Question 17
Qual o volume esperado para dimensionamento?

A) Workshop: dezenas a centenas de eventos, sem requisito de escala

B) Pequeno em produção: até 10 mil eventos por dia

C) Médio: dezenas a centenas de milhares de eventos por dia

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 18
Como o job diário de fechamento deve ser disparado e o que ele deve fazer ao fechar?

A) Agendado (EventBridge Scheduler) e também invocável manualmente com data de referência; só fecha e calcula o total

B) Somente agendado, sem execução manual

C) Agendado e manual, e ao fechar também emite um evento para notificar o cliente (sem envio real)

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 19
Como o ambiente de simulação dos webhooks deve funcionar?

A) Script de linha de comando que envia payloads de exemplo para a URL do motor

B) Endpoint de teste dentro do motor que gera e envia os payloads

C) Ambos

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 20
Qual nível de testes automatizados é esperado?

A) Testes unitários das regras de negócio (ciclo, parcelas, fechamento, idempotência) e um teste de integração do fluxo ponta a ponta

B) Somente testes unitários

C) Unitários, integração e testes de ponta a ponta da tela web

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 21
Qual idioma deve ser usado nos artefatos de documentação e na interface?

A) Português (Brasil) nos documentos e na interface; código e identificadores em inglês

B) Tudo em inglês

C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

# Extensões (opt-in)

## Question: Security Extensions
Should security extension rules be enforced for this project?

A) Yes — enforce all SECURITY rules as blocking constraints (recommended for production-grade applications)

B) No — skip all SECURITY rules (suitable for PoCs, prototypes, and experimental projects)

X) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question: Resiliency Extensions
Should the resiliency baseline be applied to this project?

**What this extension is.** Enabling it applies a set of **directional, design-time best practices** for building resilient systems, derived from the **AWS Well-Architected Framework (Reliability Pillar)** and resilience-review guidance. It steers requirements, design, and code toward fault tolerance, high availability, observability, and recoverability — covering 15 practice areas across business goals, change management, observability, high availability, disaster recovery, and continuous improvement.

**What this extension is NOT.** Enabling it does **not** make your workload production-ready, nor does it certify or guarantee any availability, RTO, or RPO target. It is a **starting point** that scaffolds good resiliency decisions early — it is not a substitute for a formal **AWS Well-Architected Review** of the built system.

Treat the output as a well-grounded **first draft of your resiliency posture** to build on and validate — not a finished, production-certified result.

A) Yes — apply the resiliency baseline as directional best practices and design-time guidance (recommended for business-critical workloads, as an informed starting point that you can validate and harden before go-live)

B) No — skip the resiliency baseline (suitable for PoCs, prototypes, and experimental projects where rapid iteration matters more than reliability)

X) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question: Property-Based Testing Extension
Should property-based testing (PBT) rules be enforced for this project?

A) Yes — enforce all PBT rules as blocking constraints (recommended for projects with business logic, data transformations, serialization, or stateful components)

B) Partial — enforce PBT rules only for pure functions and serialization round-trips (suitable for projects with limited algorithmic complexity)

C) No — skip all PBT rules (suitable for simple CRUD applications, UI-only projects, or thin integration layers with no significant business logic)

X) Other (please describe after [Answer]: tag below)

[Answer]: A 
