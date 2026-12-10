# Plano de NFR Requirements: U1 `foundation`

Unidade: U1 `foundation` (monorepo, esqueleto dos pacotes, Drizzle e conexão, base do CDK, CI). Definição em `inception/application-design/unit-of-work.md`.

## Contexto

**Functional Design ignorado.** A U1 não tem regra de negócio, modelo de domínio nem tabelas (as tabelas ficam nas U2 e U3). A regra do workflow permite ignorar a etapa quando não há lógica de negócio nova. Esta etapa parte do `unit-of-work.md`, do `tech-env.md` e dos requisitos não funcionais de `requirements.md` (seção 6).

**Já definido (não será perguntado).** TypeScript 5.x `strict` em Node.js 22, pnpm com `pnpm-lock.yaml`, Fastify com Zod, Drizzle sobre a Data API do Aurora, `date-fns` e `date-fns-tz`, dinheiro em centavos, Vitest com cobertura de 80% (100% em ciclo e parcelas), Testcontainers, Playwright, ESLint com regras de segurança, Prettier, AWS CDK em TypeScript, GitHub Actions, e os gates de CI do RNF-TST-06. Região `us-east-1`, conta única.

**Em aberto para a U1.** Ferramentas e convenções do repositório que o `tech-env.md` não fixa, e a documentação do `fast-check` (PBT-09).

**Fora desta etapa.** Aurora (ACU mínimo e máximo, backup, proteção contra exclusão), KMS, SSM, VPC e nomes dos recursos ficam no Infrastructure Design da U1. Desempenho de ponta a ponta (RNF-DES-01, 60 segundos) pertence à U4. Disponibilidade e escala não têm requisito além do volume de workshop (RNF-DES-02).

## Perguntas

Responda preenchendo a letra depois de cada `[Answer]:`. Se nenhuma opção servir, escolha "Other" e descreva.

## Question 1
Quais ambientes o projeto terá?

A) Dois ambientes na mesma conta: `dev` (com o endpoint de simulação) e `prod` (sem simulação), cada um com seus stacks

B) Um ambiente de trabalho (`dev`) implantado. O CDK aceita o parâmetro `stage` (`dev` ou `prod`), e um teste de `cdk synth` com `stage=prod` garante que o stack de simulação não é criado (RF-73). O `prod` não é implantado agora

C) Other (please describe after [Answer]: tag below)

Recomendação: B. O volume é de workshop e a conta é única. Dois clusters Aurora dobram o custo sem requisito que justifique. O `stage` mantém a regra de RF-73 verificável.

[Answer]: B

## Question 2
Como orquestrar as tarefas do monorepo (build, teste, lint)?

A) Somente `pnpm` workspaces, com scripts na raiz (`pnpm -r`, `pnpm --filter`)

B) `pnpm` com Turborepo (cache de tarefas e ordem por dependência)

C) `pnpm` com Nx

D) Other (please describe after [Answer]: tag below)

Recomendação: A. São 9 pacotes e 4 pessoas. Turborepo ou Nx podem entrar depois, sem mudar a estrutura.

[Answer]: B

## Question 3
Qual formato de módulo e como empacotar as Lambdas?

A) ESM em todo o monorepo (`"type": "module"`), com as Lambdas empacotadas pelo esbuild via `NodejsFunction` do CDK

B) CommonJS, com as Lambdas empacotadas pelo esbuild via `NodejsFunction` do CDK

C) Other (please describe after [Answer]: tag below)

Recomendação: A. O runtime `nodejs22.x` suporta ESM e o esbuild gera um arquivo por Lambda, o que reduz o arranque a frio. O `apps/web` com Vite já é ESM.

[Answer]: A

## Question 4
Como os pacotes do monorepo se enxergam em TypeScript?

A) Pelo código-fonte: cada pacote exporta `src/index.ts` diretamente, sem etapa de build das bibliotecas. O esbuild, o Vite e o Vitest resolvem o TypeScript, e o `tsc --noEmit` valida os tipos

B) Por project references (`tsc -b`), com os pacotes compilados para `dist/` antes de serem usados

C) Other (please describe after [Answer]: tag below)

Recomendação: A. Evita compilar `packages/domain` antes de cada teste e de cada empacotamento. O `tsc --noEmit` já é um gate do CI.

[Answer]: A

## Question 5
Qual biblioteca de log estruturado?

A) `pino` (o Fastify já usa), com `redact` configurado para campos de dados pessoais, atrás da interface `Logger` do `shared`

B) AWS Lambda Powertools para TypeScript (`Logger`), atrás da interface `Logger` do `shared`

C) Um wrapper próprio sobre `console` com saída JSON, sem biblioteca

D) Other (please describe after [Answer]: tag below)

Recomendação: A. A API (Fastify) e as outras Lambdas passam a usar a mesma biblioteca, e o `redact` reduz o risco de gravar `holderName` ou o payload (RNF-CON-03).

[Answer]: A

## Question 6
Qual o nível de rastreamento no X-Ray (RNF-CON-03)?

A) Só o rastreamento ativo das Lambdas (um segmento por invocação), sem instrumentar o SDK

B) Rastreamento ativo mais a instrumentação dos clientes do AWS SDK v3 (SQS, RDS Data API, Secrets Manager e SSM) com `aws-xray-sdk-core`, para ver cada chamada como subsegmento e propagar o rastro da API ao consumidor pela SQS

C) Rastreamento ativo mais o `Tracer` do AWS Lambda Powertools

D) Other (please describe after [Answer]: tag below)

Recomendação: B. É a forma de ver onde se gastam os 60 segundos entre o webhook e a fatura (RNF-DES-01) sem adicionar o Powertools.

[Answer]: B

## Question 7
Como configurar os limites de cobertura no Vitest?

A) Na U1: v8 como provedor, 80% de linhas no global e limites de 100% por caminho já declarados para ciclo (`packages/domain/src/cycles/**`) e parcelas, com os arquivos ainda inexistentes

B) Na U1: v8 como provedor e 80% de linhas no global. Os limites de 100% por caminho entram nas unidades que criam os arquivos (U2 para ciclo, U3 para parcelas)

C) Other (please describe after [Answer]: tag below)

Recomendação: B. Limites por caminho sobre arquivos que ainda não existem geram falhas ou são ignorados, conforme a versão do Vitest. Cada unidade adiciona o seu limite junto com o código.

[Answer]: B

## Question 8
Qual a configuração padrão do `fast-check` (PBT-09)?

A) `fast-check` com `@fast-check/vitest`, 100 execuções por propriedade, semente aleatória a cada execução. Em falha, o Vitest mostra a semente e o caminho do contraexemplo, e o teste é reproduzido com `FC_SEED` e `FC_PATH`

B) `fast-check` com 100 execuções e semente fixa no CI (build determinístico) e aleatória localmente

C) Other (please describe after [Answer]: tag below)

Recomendação: A. A semente aleatória no CI continua encontrando casos novos, e a semente impressa na falha mantém a reprodutibilidade exigida pela PBT-09.

[Answer]: A

## Question 9
Como separar testes de propriedade dos testes baseados em exemplos (PBT-10)?

A) Arquivos diferentes: `*.test.ts` para exemplos e `*.property.test.ts` para propriedades, na mesma pasta do código

B) No mesmo arquivo, em blocos `describe` separados ("exemplos" e "propriedades")

C) Other (please describe after [Answer]: tag below)

Recomendação: A. A separação por arquivo deixa claro o que é cada tipo (PBT-10) e permite rodar só um deles.

[Answer]: A

## Question 10
Qual o escopo dos workflows do GitHub Actions entregues pela U1?

A) Só o workflow de pull request com os gates do RNF-TST-06 (`tsc --noEmit`, ESLint, `prettier --check`, Vitest com cobertura, `pnpm audit`, `cdk synth`). O deploy fica manual (`cdk deploy`) até a U7 criar o Playwright

B) Workflow de pull request e workflow de deploy (OIDC com a conta AWS, `cdk deploy` depois dos gates e do Playwright)

C) Other (please describe after [Answer]: tag below)

Recomendação: A. O Playwright só existe na U7 e a função do OIDC depende da conta, que ainda não foi informada. O workflow de deploy entra quando houver o que implantar de forma contínua.

[Answer]: A

## Question 11
Qual o nível de falha do `pnpm audit` no CI (RNF-SEG-08)?

A) Falha com vulnerabilidades `high` ou `critical` (`--audit-level high`)

B) Falha com qualquer vulnerabilidade, inclusive `low` e `moderate`

C) Other (please describe after [Answer]: tag below)

Recomendação: A. Falhas em `low` e `moderate` em dependências de desenvolvimento travariam os pull requests sem relação com o código do projeto.

[Answer]:A 

## Question 12
Quais regras de segurança o ESLint aplica (RNF-MNT-03)?

A) `typescript-eslint` no modo `strict-type-checked` mais `eslint-plugin-security`

B) `typescript-eslint` no modo `strict-type-checked` mais `eslint-plugin-security` e `eslint-plugin-sonarjs`

C) Other (please describe after [Answer]: tag below)

Recomendação: A. O `strict-type-checked` já proíbe `any` implícito e cobre o requisito de `any` sem justificativa. O `eslint-plugin-security` cobre o que o `tech-env.md` pede. O `sonarjs` pode gerar ruído em código de domínio.

[Answer]: A

## Pergunta de acompanhamento

A análise das respostas Q1 a Q12 não encontrou contradição nem resposta vaga. Registro as escolhas: Q1 = B, Q2 = B (Turborepo, diferente da recomendação), Q3 = A, Q4 = A, Q5 = A, Q6 = B, Q7 = B, Q8 = A, Q9 = A, Q10 = A, Q11 = A, Q12 = A. A Q2 = B é compatível com a Q4 = A: sem etapa de build das bibliotecas, o Turborepo orquestra `typecheck`, `lint`, `test` e `synth`, e guarda o resultado em cache.

Um fato novo afeta a Q6 = B, e deveria ter constado na recomendação da Q6. A página oficial da AWS informa que, desde 25 de fevereiro de 2026, os SDKs e o daemon do X-Ray (incluindo `aws-xray-sdk-core`, que a opção B usa) estão em modo de manutenção: só recebem correções de segurança, sem novos recursos. A AWS recomenda migrar para OpenTelemetry. Fontes: https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-daemon-timeline.html e https://docs.aws.amazon.com/xray/latest/devguide/xray-sdk-migration.html.

### Follow-up Question 1
Como instrumentar as chamadas ao AWS SDK (SQS, Data API, Secrets Manager e SSM) no X-Ray?

A) Manter a Q6 = B com `aws-xray-sdk-core` (`captureAWSv3Client`), concentrando a instrumentação em uma só função de criação de clientes, para trocar depois por OpenTelemetry sem alterar o restante do código

B) OpenTelemetry por camada Lambda (AWS Lambda Layer for OpenTelemetry ou camada ADOT gerenciada), configurada no CDK, sem código de captura no repositório

C) Só o rastreamento ativo das Lambdas (Q6 = A original), sem subsegmentos das chamadas ao SDK, e reavaliar quando houver necessidade

D) Other (please describe after [Answer]: tag below)

Recomendação: A. A instrumentação por `captureAWSv3Client` atua sobre o cliente, sem depender de como o código é empacotado. A opção B (auto-instrumentação por camada) corrige módulos carregados em tempo de execução, e não verifiquei se isso funciona com o código ESM empacotado pelo esbuild (Q3 = A). Se funcionar, a migração depois é pontual. A opção C perde a visibilidade dos 60 segundos (RNF-DES-01).

[Answer]: A
### Correção da Q8
O texto da opção A da Q8 dizia que o teste seria reproduzido com `FC_SEED` e `FC_PATH`. O `@fast-check/vitest` não lê essas variáveis. Ele aceita a semente por `fc.configureGlobal({ seed })` ou por `test.prop(..., { seed, path })`. A decisão da Q8 = A continua (100 execuções, semente aleatória impressa na falha). Para reproduzir uma falha, o arquivo de configuração do Vitest da U1 lê `FC_SEED` e repassa a `fc.configureGlobal` (NFR-FND-13).

## Checklist do plano

- [x] Analisar o contexto da unidade (Functional Design ignorado, `unit-of-work.md`, `tech-env.md`, requisitos não funcionais)
- [x] Criar o plano com perguntas (Q1 a Q12)
- [x] Coletar respostas (Q1 a Q12)
- [x] Analisar ambiguidades e contradições (nenhuma; um fato novo sobre o X-Ray gerou o Follow-up 1)
- [x] Responder o Follow-up 1 (A)
- [x] Gerar `aidlc-docs/construction/foundation/nfr-requirements/nfr-requirements.md`
- [x] Gerar `aidlc-docs/construction/foundation/nfr-requirements/tech-stack-decisions.md` (inclui a seleção e a configuração do `fast-check`, PBT-09)
- [x] Apresentar a mensagem de conclusão e aguardar aprovação (aprovação pendente)

## Conformidade com extensões

| Extensão | Situação |
|---|---|
| Security Baseline | Desabilitada, não verificada |
| Resiliency Baseline | Desabilitada, não verificada |
| Property-Based Testing | PBT-09 cumprida nesta etapa, pelas Q8 e Q9 e pelo `tech-stack-decisions.md`. PBT-01 não se aplica (sem Functional Design). Demais regras ficam para Code Generation e Build and Test |
