# Plano de Units Generation

Contexto: projeto greenfield, monólito modular em pnpm monorepo (Q7 = A do Application Design). 30 histórias em 6 épicos, 4 módulos de domínio e 6 apps (`api`, `consumer`, `closing-job`, `simulator`, `cli`, `web`) mais `infra`. Base: `requirements.md`, `stories.md`, `tech-env.md` e `application-design/`.

Definição usada aqui: uma unidade de trabalho é um agrupamento lógico de histórias entregue e testado em conjunto. Cada unidade passa por Functional Design, NFR Requirements, NFR Design, Infrastructure Design e Code Generation. Depois de todas, Build and Test roda uma vez.

## Decomposição candidata (ponto de partida para as perguntas)

Esta proposta é uma hipótese. As respostas abaixo a confirmam ou alteram.

| Unidade | Conteúdo | Histórias |
|---|---|---|
| `foundation` | Monorepo, `shared`, esquema Drizzle e migrations, `customers`, `cycles`, base do CDK (Aurora, KMS, SSM) e CI | US-4.2 (parte de cálculo e cadastro) |
| `ledger-core` | `ledger`, `invoices` (alocação), `ApplyEventService`, parcelas, estornos, pendências, total da fatura | US-2.1 a 2.7, 3.1 a 3.3, 4.1, 4.3 a 4.7 |
| `ingestion` | `apps/api` (webhook e verificação ECDSA), SQS com DLQ, `apps/consumer` | US-1.1 a 1.3 |
| `closing` | `apps/closing-job`, `closeDueInvoices`, EventBridge Scheduler | US-5.1 a 5.3 |
| `query-api` | `QueryService`, rotas `/v1`, paginação, erros, authorizer JWT, Cognito | US-3.4, 6.1 (backend), 6.2 a 6.4, 6.6 |
| `web` | SPA React, CloudFront, rotas e telas | US-6.1 (SPA), 6.5 |
| `simulation-seed` | `packages/simulation`, `apps/cli`, `apps/simulator` | RF-70 a RF-73 |

Ordem candidata: `foundation`, `ledger-core`, `ingestion`, `closing`, `query-api`, `web`, `simulation-seed`.

## Perguntas

Responda preenchendo a letra depois de cada `[Answer]:`. Se nenhuma opção servir, escolha "Other" e descreva.

## Question 1
Qual critério principal deve agrupar as histórias em unidades?

A) Por componente implantável (Lambda ou app), como na tabela candidata

B) Por épico (E1 a E6), uma unidade por épico

C) Por fatia vertical ponta a ponta (por exemplo, "compra à vista até aparecer na fatura"), cada fatia atravessando vários módulos

D) Other (please describe after [Answer]: tag below)

Recomendação: A. Os módulos de domínio já estão separados no Application Design e cada Lambda tem ciclo de teste próprio. Os épicos E2, E3 e E4 compartilham o `ApplyEventService`, então a opção B dividiria o mesmo código entre unidades.

[Answer]: B

## Question 2
O núcleo de domínio (`ledger` e `invoices` com `ApplyEventService`, parcelas, estornos e pendências) deve ser uma unidade única ou ser dividido?

A) Uma unidade única `ledger-core`, porque `ApplyEventService` usa os dois módulos na mesma transação

B) Duas unidades: `invoices` (alocação, ciclos, total) primeiro e `ledger` (eventos, pendências) depois

C) Três unidades: parcelas e alocação, estornos, pendências e eventos fora de ordem

D) Other (please describe after [Answer]: tag below)

Recomendação: A. É o maior risco do projeto (regras de ciclo, parcelas e estornos), mas as regras se testam juntas. Dividir cria contratos entre unidades que mudam durante o Functional Design.

[Answer]: A

## Question 3
Onde ficam `customers`, `cycles` e `shared`?

A) Na unidade `foundation`, junto com o esquema do banco, o monorepo e a base do CDK

B) `customers`, `cycles` e `shared` em uma unidade de domínio própria, e a `foundation` só com monorepo, esquema e CDK

C) Cada módulo vai para a unidade que mais o usa (`cycles` com `ledger-core`, `customers` com `foundation`)

D) Other (please describe after [Answer]: tag below)

Recomendação: A. `foundation` vira a base única que as outras unidades importam, e `cycles` é puro e pequeno.

[Answer]: B

## Question 4
Qual a ordem de entrega das unidades?

A) `foundation`, `ledger-core`, `ingestion`, `closing`, `query-api`, `web`, `simulation-seed` (como na tabela candidata)

B) Igual à A, mas `simulation-seed` logo depois de `ledger-core`, para ter dados de teste cedo

C) Ponta a ponta mínima primeiro: `foundation`, `ingestion` com `ledger-core` simplificado, depois refinamento das regras

D) Other (please describe after [Answer]: tag below)

Recomendação: B. O seed e os payloads de simulação ajudam a testar `ingestion`, `closing` e `query-api`, e os de simulação dependem só do contrato do evento Stark.

[Answer]: A

## Question 5
As unidades são construídas em sequência ou em paralelo pelo time de 4 pessoas?

A) Em sequência, uma unidade por vez

B) Sequência para `foundation` e `ledger-core`, depois paralelo para `ingestion`, `closing`, `query-api` e `web`

C) Paralelo desde o início, com contratos (portas e esquema) definidos antes

D) Other (please describe after [Answer]: tag below)

Recomendação: B. Depois que o esquema e `ledger-core` existem, as quatro unidades seguintes dependem só das portas do domínio e do esquema, sem depender entre si (exceto `web` sobre `query-api`).

[Answer]: B

## Question 6
A API de consulta e a SPA devem ser unidades separadas?

A) Separadas: `query-api` e `web`, porque a SPA depende só do contrato HTTP e usa stack e testes diferentes (Playwright)

B) Uma unidade única `analyst-portal` com API de consulta e SPA

C) Other (please describe after [Answer]: tag below)

Recomendação: A. O contrato `/v1` permite desenvolver a SPA contra o contrato enquanto a API é construída.

[Answer]: A

## Question 7
Onde fica a infraestrutura CDK?

A) Cada unidade tem o seu stack ou construct em `infra/` (por exemplo, `DataStack`, `IngestionStack`, `ClosingStack`, `QueryApiStack`, `WebStack`), criado no Infrastructure Design da unidade

B) Uma unidade `infra` própria com todos os stacks, entregue antes das demais

C) Um stack único, com constructs por unidade, criado aos poucos

D) Other (please describe after [Answer]: tag below)

Recomendação: A. O plano de execução já prevê Infrastructure Design por unidade. A `foundation` entrega o stack de dados e as bases compartilhadas (KMS, SSM).

[Answer]: A

## Question 8
Onde ficam os testes que atravessam unidades (integração com Testcontainers, contrato e E2E com Playwright)?

A) Os testes de cada unidade ficam na unidade. Os que atravessam unidades (E2E ponta a ponta, contrato entre `ingestion` e `ledger-core`) ficam em Build and Test

B) Todos os testes de integração e E2E ficam em Build and Test, e as unidades têm só testes unitários e de propriedade

C) Cada unidade entrega os próprios testes de integração e E2E, e Build and Test só executa tudo e reporta

D) Other (please describe after [Answer]: tag below)

Recomendação: A. Mantém o PBT e os testes unitários perto do código e deixa o E2E para quando as unidades estiverem integradas.

[Answer]: B

## Question 9
Qual convenção de nomes e de organização de documentação por unidade?

A) Nomes em inglês e kebab-case (como na tabela candidata). Documentos em `aidlc-docs/construction/{unit-name}/`. Código em `packages/` e `apps/` na raiz do workspace

B) Nomes em português e kebab-case, documentos em `aidlc-docs/construction/{nome-da-unidade}/`, código nos mesmos diretórios

C) Other (please describe after [Answer]: tag below)

Recomendação: A. O código e os identificadores do projeto já estão em inglês (`ledger`, `invoices`, `cycles`). A documentação segue em português.

[Answer]: A

## Perguntas de acompanhamento

A análise das respostas Q1 a Q9 encontrou uma contradição e duas lacunas. Resolva antes da aprovação do plano.

### Contradição: Q1 = B contra Q2 = A, Q3 = B e Q6 = A
Na Q1 você escolheu agrupar por épico, uma unidade por épico. Outras respostas não seguem esse critério:
- Q2 = A mantém E2 (registro no ledger), E3 (eventos fora de ordem) e E4 (ciclos, faturas e parcelas) em uma só unidade, `ledger-core`.
- Q6 = A divide E6 (consulta pelo analista) em duas unidades, `query-api` e `web`.
- Q3 = B cria uma unidade de domínio (`customers`, `cycles`, `shared`) e Q4 = A inclui `foundation` e `simulation-seed`. Nenhuma dessas é um épico.

### Follow-up Question 1
Como resolver a diferença entre a Q1 e as demais respostas?

A) Manter Q2 a Q9 como respondidas. Os épicos guiam o agrupamento das histórias, com duas exceções declaradas: E2, E3 e E4 ficam juntos em `ledger-core`, e E6 se divide em `query-api` e `web`. Mapa: E1 em `ingestion`, E2 a E4 em `ledger-core`, E5 em `closing`, E6 em `query-api` e `web`. As unidades sem histórias (`foundation`, a unidade de domínio e `simulation-seed`) existem como apoio

B) Seguir a Q1 ao pé da letra: uma unidade por épico (E1 a E6, seis unidades com histórias), o que desfaz a Q2 = A e a Q6 = A. As unidades de apoio (`foundation`, a unidade de domínio e `simulation-seed`) continuam além dessas seis

C) Other (please describe after [Answer]: tag below)

Recomendação: A. `ApplyEventService` aplica compra, estorno, pendência e parcelas na mesma transação, e dividir E2, E3 e E4 espalharia esse código por três unidades.

[Answer]: A

### Lacuna: unidade de domínio (Q3 = B) fora da ordem de entrega (Q4 = A, Q5 = B)
A Q3 = B cria uma unidade com `customers`, `cycles` e `shared`. A tabela candidata e a ordem da Q4 = A não a incluem, e a Q5 = B só cita `foundation` e `ledger-core` como sequenciais. Neste plano, a unidade se chama `domain-base`.

### Follow-up Question 2
Onde `domain-base` entra na ordem de entrega e como ela se relaciona com `foundation`?

A) Em sequência, depois da `foundation` e antes de `ledger-core`: `foundation`, `domain-base`, `ledger-core`, depois o restante como na Q4 = A e Q5 = B

B) Em paralelo com a `foundation`, e as duas terminam antes de `ledger-core`

C) Antes da `foundation`: `domain-base`, `foundation`, `ledger-core`, depois o restante

D) Other (please describe after [Answer]: tag below)

Recomendação: A. O repositório de `customers` precisa do esquema e da conexão da `foundation`, e o time conclui uma unidade por vez até `ledger-core`.

[Answer]: A

### Lacuna: dono do esquema do banco (Q3 = B)
A Q3 = B deixa para a `foundation` "monorepo, esquema e CDK". Mas o Application Design diz que cada tabela tem um único módulo dono (`customers` e `cards` em `customers`, lançamentos em `ledger`, faturas em `invoices`). Não está definido se a `foundation` cria todas as tabelas ou só a estrutura do esquema.

### Follow-up Question 3
Quem cria as tabelas e as migrations do Drizzle?

A) A `foundation` cria o Drizzle, a conexão com a Data API e as migrations de todas as tabelas (`customers`, `cards`, `ledger_entries`, `invoices`, `processed_events`, `pending_events` e as demais). As unidades seguintes só usam

B) A `foundation` cria só o Drizzle, a conexão e a pasta de migrations. Cada unidade adiciona as migrations das tabelas dos módulos que ela entrega (`domain-base`: `customers` e `cards`. `ledger-core`: `ledger`, `invoices` e `event-inbox`)

C) Other (please describe after [Answer]: tag below)

Recomendação: B. Cada unidade passa pelo Functional Design e pode ajustar as colunas das suas tabelas, e as tabelas refletem o modelo de dados detalhado nessa etapa.

[Answer]: B

## Checklist do plano

### Parte 1: Planejamento
- [x] Criar o plano de decomposição com perguntas
- [x] Coletar respostas Q1 a Q9
- [x] Analisar ambiguidades e contradições (1 contradição e 2 lacunas encontradas)
- [x] Responder as perguntas de acompanhamento (Follow-up 1 = A, Follow-up 2 = A, Follow-up 3 = B)
- [x] Analisar as respostas dos follow-ups (sem novas ambiguidades)
- [x] Aprovação do plano pelo usuário ("Aprovado")

### Parte 2: Geração (após a aprovação)
- [x] Gerar `aidlc-docs/inception/application-design/unit-of-work.md` com definições e responsabilidades das unidades, incluindo a estratégia de organização de código (greenfield)
- [x] Gerar `aidlc-docs/inception/application-design/unit-of-work-dependency.md` com a matriz de dependências
- [x] Gerar `aidlc-docs/inception/application-design/unit-of-work-story-map.md` mapeando histórias a unidades
- [x] Validar limites e dependências entre unidades
- [x] Garantir que as 30 histórias e RF-70 a RF-73 estão atribuídos a unidades
- [x] Atualizar `aidlc-state.md` e `audit.md`

## Conformidade com extensões

| Extensão | Situação |
|---|---|
| Security Baseline | Desabilitada, não verificada |
| Resiliency Baseline | Desabilitada, não verificada |
| Property-Based Testing | Habilitada. Nesta etapa, N/A (decomposição em unidades). Os pontos de PBT por unidade ficam no Functional Design e no Code Generation |
