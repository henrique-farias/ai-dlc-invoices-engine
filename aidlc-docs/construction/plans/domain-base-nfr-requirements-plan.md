# Plano de NFR Requirements: U2 `domain-base`

Base: `construction/domain-base/functional-design/` (aprovado em 2026-12-10), `construction/foundation/nfr-requirements/` (stack e NFR-FND-01 a NFR-FND-25), `requirements.md` (seção 6) e `tech-env.md`.

## 1. O que já está decidido e não volta a ser perguntado

| Tema | Decisão | Origem |
|---|---|---|
| Linguagem, runtime, módulos | TypeScript 5.9 `strict`, Node.js 22, ESM, resolução pelo código-fonte | U1, NFR-FND-05 a NFR-FND-09 |
| Banco e acesso | Aurora PostgreSQL 17 pela Data API, Drizzle, migrations do `drizzle-kit` | U1 |
| Testes | Vitest, `fast-check` com `@fast-check/vitest`, `*.test.ts` e `*.property.test.ts`, semente por `FC_SEED` | U1, PBT-08 a PBT-10 |
| Testes de integração do repositório | Testcontainers com `pg` e o mesmo schema, executados em Build and Test | RNF-TST-02, Q8 = B das unidades |
| Validação nas fronteiras | Zod (RNF-SEG-04) | `tech-env.md` |
| Escala e desempenho | Volume de workshop, sem teste de carga (RNF-DES-02). As funções de `cycles` são puras e de custo constante. O cadastro roda só na seed | `requirements.md` |
| Disponibilidade | Herdada da Lambda e do Aurora. A U2 não cria recurso de infraestrutura além das tabelas | U1 |

Versões consultadas no registro do npm em 2026-12-10: `date-fns` 4.4.0, `date-fns-tz` 3.2.0 (aceita `date-fns` 3 ou 4), `@date-fns/tz` 1.5.0, `uuid` 14.0.3, `pino` 10.4.0, `zod` 4.6.7.

## 2. Checklist

- [x] Passo 1: analisar o Functional Design da U2
- [x] Passo 2: criar este plano com as perguntas
- [x] Passo 3: coletar as respostas e verificar ambiguidades (Q1 a Q6 = A, sem ambiguidades)
- [x] Passo 4: gerar `nfr-requirements.md` (requisitos NFR-DMB-01 a NFR-DMB-20, com critério de verificação)
- [x] Passo 5: gerar `tech-stack-decisions.md` (bibliotecas da U2 e versões)
- [x] Passo 6: verificar PBT-09 para as bibliotecas novas e apresentar para aprovação

## 3. Perguntas

Preencha a letra depois de cada `[Answer]:`. Se nenhuma opção servir, use a última e descreva.

## Question 1
A U1 decidiu usar `pino` atrás da interface `Logger`, com `redact` para dados pessoais (decisão 5). O Functional Design da U2 trocou o `redact` (lista de bloqueio) por uma lista de permissão (Q10 = B, regra SH-07). Como fica a implementação?

A) `pino` continua por baixo. O `Logger` do `shared` aplica a lista de permissão antes de entregar a entrada ao `pino`, e o `redact` do `pino` fica como segunda barreira para `holderName`, `name`, `cardId` e `payload`. O Fastify (U4) usa a mesma instância

B) Sem `pino` no `packages/domain`. O `Logger` grava a linha JSON direto na saída padrão. O Fastify (U4) usa o `pino` dele, configurado na U4 com o mesmo filtro

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 2
Como gerar o UUID v7 dos clientes (regra SH-11, ids crescentes no mesmo processo, inclusive no mesmo milissegundo)?

A) Pacote `uuid` (função `v7`, que segue o RFC 9562 e mantém a ordem dentro do processo)

B) Implementação própria em `shared`, com `crypto.getRandomValues` do Node e contador monotônico

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3
De onde as Lambdas leem o parâmetro global `closingOffsetDays` (US-4.2 #5: trocar sem mudar o código)?

A) Parâmetro do SSM (`/card-invoice-engine/<stage>/closing-offset-days`), resolvido na implantação pelo CDK e entregue às Lambdas como variável de ambiente `CLOSING_OFFSET_DAYS`. Trocar o valor exige atualizar o SSM e reimplantar, e todas as Lambdas passam a usar o novo valor ao mesmo tempo

B) Parâmetro do SSM lido por cada Lambda na inicialização, com cache. Trocar o valor só exige atualizar o SSM, mas Lambdas já iniciadas continuam com o valor antigo até reiniciar, e por um tempo duas Lambdas podem usar valores diferentes

C) Constante no `StageConfig` do CDK (`infra/lib/stage.ts`), entregue como variável de ambiente. Trocar o valor muda o código de infraestrutura, não o do domínio

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 4
Qual biblioteca de fuso usar com o `date-fns` 4? O `tech-env.md` cita `date-fns-tz`. O próprio projeto `date-fns` publica `@date-fns/tz`, feito para a versão 4.

A) `date-fns` 4 com `date-fns-tz` 3, como está no `tech-env.md`

B) `date-fns` 4 com `@date-fns/tz` (desvio do `tech-env.md`, registrado nas decisões de stack)

C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 5
Qual meta de cobertura vale para a U2? O plano de execução exige 100% de linhas em ciclo e parcelas e 80% no global.

A) 100% de linhas e de ramos em `cycles`. O restante da U2 segue os 80% de linhas do pacote

B) 100% de linhas e de ramos em `cycles` e nas partes puras de `shared` (validação de `Cents` e `IsoDate`, cursor, filtro do `Logger`). O restante segue os 80%

C) 100% de linhas em `cycles`, sem meta de ramos. O restante segue os 80%

D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 6
Como validar a entrada do `registerCustomer` (regras CU-02 a CU-04, que lançam `RangeError`)?

A) Esquema Zod no módulo `customers`, com o erro do Zod convertido em `RangeError` (só o caminho do campo e a regra, sem o valor). O mesmo esquema serve para ler o arquivo da seed na U8

B) Validação escrita à mão, sem Zod no domínio. O Zod fica só nas bordas (API, consumidor, CLI)

C) Other (please describe after [Answer]: tag below)

[Answer]: A
