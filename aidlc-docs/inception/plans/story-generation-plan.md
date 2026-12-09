# Plano de Geração de User Stories

Base: `aidlc-docs/inception/requirements/requirements.md` (aprovado). Avaliação: `user-stories-assessment.md`.

Preencha a letra após cada `[Answer]:`. Se nenhuma opção servir, escolha "Other" e descreva. Suas respostas ficam registradas como trilha de decisão.

## Abordagens possíveis de divisão

| Abordagem | Como organiza | Vantagem | Desvantagem |
|---|---|---|---|
| Baseada em jornada | Histórias seguem o fluxo ponta a ponta (webhook até a tela) | Mostra o valor entregue de ponta a ponta | Histórias maiores, difíceis de estimar |
| Baseada em funcionalidade | Histórias por capacidade (ingestão, ledger, fechamento, consulta) | Histórias pequenas e independentes | Perde a visão do fluxo completo |
| Baseada em persona | Histórias agrupadas por ator | Boa leitura para o negócio | Regras de domínio ficam espalhadas |
| Baseada em domínio | Histórias por módulo (`ledger`, `invoices`, `cycles`) | Alinha com o monólito modular | Menos foco no usuário |
| Épicos hierárquicos | Épicos com histórias filhas | Boa rastreabilidade com os requisitos | Mais cerimônia |

## Perguntas

## Question 1
Qual abordagem de divisão de histórias usar?

A) Épicos por jornada, com histórias por funcionalidade dentro de cada épico (híbrido hierárquico)

B) Somente por funcionalidade (lista plana)

C) Somente por persona

D) Somente por domínio (`ledger`, `invoices`, `cycles`)

E) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 2
Quais personas incluir em `personas.md`?

A) Analista financeiro, operador de engenharia e emissor (Stark Infra) como ator de sistema

B) Somente analista financeiro e operador de engenharia

C) Somente analista financeiro

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3
Qual formato usar para cada história?

A) "Como [persona], quero [ação], para [benefício]", com critérios de aceite em Dado/Quando/Então

B) "Como [persona], quero [ação], para [benefício]", com critérios de aceite em lista de verificação

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 4
Qual granularidade de história?

A) Pequena: uma regra ou comportamento por história (por exemplo, uma história por tipo de evento `log.type`)

B) Média: uma capacidade por história (por exemplo, "processar compras e estornos")

C) Mista: média para o fluxo comum e pequena para regras de borda (parcelas, fora de ordem, ciclo)

D) Other (please describe after [Answer]: tag below)

[Answer]: C

## Question 5
As histórias devem referenciar os IDs de requisito (RF, RNF)?

A) Sim, cada história lista os RF e RNF que cobre

B) Não, histórias independentes dos IDs

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 6
As propriedades de PBT-01 (seção 8 de `requirements.md`) devem aparecer nas histórias?

A) Sim, cada história de regra de negócio indica a propriedade candidata associada. O detalhamento fica no Functional Design

B) Não, as propriedades ficam só no Functional Design

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 7
Como tratar as histórias de infraestrutura e plataforma (CDK, CI/CD, seed, simulação)?

A) Incluir como histórias do operador de engenharia, com critérios de aceite

B) Deixar fora das histórias e cobrir só no Infrastructure Design e Code Generation

C) Incluir só a simulação e o seed (RF-70 a RF-73) e deixar CDK e CI/CD de fora

D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 8
Priorização das histórias: como indicar?

A) Sem prioridade. O Units Generation define a ordem

B) Marcar cada história como Must, Should ou Could

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Plano de execução (Parte 2: Geração)

Executar depois da aprovação deste plano.

- [x] Passo 1: Ler `requirements.md` e as respostas deste plano
- [x] Passo 2: Gerar `aidlc-docs/inception/user-stories/personas.md` com as personas definidas na Pergunta 2
  - [x] Perfil, objetivos, dores e contexto de uso de cada persona
- [x] Passo 3: Definir os épicos e a estrutura conforme a Pergunta 1
- [x] Passo 4: Gerar `aidlc-docs/inception/user-stories/stories.md` seguindo INVEST
  - [x] Ingestão de webhooks e assinatura (RF-01 a RF-06)
  - [x] Ledger, idempotência e regras por tipo de evento (RF-10 a RF-25)
  - [x] Eventos fora de ordem e estornos pendentes (RF-26 a RF-29)
  - [x] Ciclos, faturas e parcelas (RF-30 a RF-39)
  - [x] Job de fechamento (RF-40 a RF-43)
  - [x] API de consulta e tela web (RF-50 a RF-52, RF-60 a RF-64)
  - [x] Seed e simulação (RF-70 a RF-73): fora das histórias por decisão (Q7 = B), registrado na seção "Cobertura"
  - [x] Infraestrutura e plataforma: fora das histórias (Q7 = B)
- [x] Passo 5: Escrever critérios de aceite no formato da Pergunta 3, cobrindo os 14 cenários da seção 7 de `requirements.md`
- [x] Passo 6: Mapear personas para histórias e histórias para RF/RNF (conforme Perguntas 5 e 6)
- [x] Passo 7: Verificar INVEST e cobertura dos requisitos
- [x] Passo 8: Atualizar `aidlc-state.md` e registrar no `audit.md`
