# Decisões de stack tecnológica: U1 `foundation`

Fontes: `tech-env.md` (stack fixada) e as respostas do `construction/plans/foundation-nfr-requirements-plan.md`.

Política de versões: o `pnpm-lock.yaml` fixa as versões instaladas. Ao instalar, usar as versões estáveis mais recentes compatíveis com Node.js 22 LTS e entre si. As compatibilidades conhecidas estão na seção 4. Nenhuma versão de biblioteca é fixada neste documento.

## 1. Stack já definida (`tech-env.md`)

A U1 não altera estas decisões.

| Área | Escolha |
|---|---|
| Linguagem e runtime | TypeScript 5.x `strict`, Node.js 22 LTS (`nodejs22.x` na Lambda) |
| Gerenciador de pacotes | pnpm, com `pnpm-lock.yaml` versionado |
| API | Fastify, Zod (`fastify-type-provider-zod`), `@fastify/aws-lambda` |
| Frontend | React, Vite, TanStack Router |
| Dados | Drizzle ORM (`drizzle-orm/aws-data-api/pg`), migrations versionadas, Aurora Serverless v2 PostgreSQL pela Data API |
| Datas e dinheiro | `date-fns` e `date-fns-tz` no fuso `America/Sao_Paulo`. Dinheiro em inteiros em centavos |
| Nuvem | AWS (`us-east-1`), API Gateway HTTP API, Lambda, SQS com DLQ, EventBridge Scheduler, S3 e CloudFront, Cognito, KMS, Secrets Manager e SSM, CloudWatch e X-Ray |
| IaC e CI/CD | AWS CDK em TypeScript, GitHub Actions |
| Testes | Vitest, Testcontainers (PostgreSQL com o driver `pg`), Playwright |
| Proibidos | JavaScript puro em produção, `any` sem justificativa, `moment`, decimais para dinheiro, RDS Proxy, DynamoDB, EC2 e containers próprios, Prisma, `endToEndId` como chave de idempotência |

## 2. Decisões desta etapa

| # | Área | Escolha | Alternativas descartadas | Motivo | Origem |
|---|---|---|---|---|---|
| 1 | Orquestração do monorepo | pnpm workspaces com Turborepo (tarefas `typecheck`, `lint`, `format:check`, `test`, `synth`, `audit`) | Só pnpm. Nx | O time quis cache de tarefas e execução em ordem de dependência desde o início | Q2 = B |
| 2 | Formato de módulo | ESM em todo o monorepo | CommonJS | Runtime `nodejs22.x` suporta ESM. O Vite já é ESM | Q3 = A |
| 3 | Empacotamento das Lambdas | esbuild via `NodejsFunction` do `aws-cdk-lib`, uma saída por Lambda | CommonJS com esbuild. Compilar com `tsc` | Menor arranque a frio. Sem etapa de build própria | Q3 = A |
| 4 | Resolução entre pacotes | Pelo código-fonte (`exports` para `src/index.ts`), `moduleResolution: Bundler`, sem build das bibliotecas | Project references com `tsc -b` | Evita compilar `packages/domain` antes de cada teste e de cada empacotamento | Q4 = A |
| 5 | Log estruturado | `pino`, com `redact` para dados pessoais, atrás da interface `Logger` do `shared` | Powertools `Logger`. Wrapper próprio sobre `console` | O Fastify já usa `pino`. As demais Lambdas seguem a mesma biblioteca | Q5 = A |
| 6 | Rastreamento | Rastreamento ativo das Lambdas mais `aws-xray-sdk-core` (`captureAWSv3Client`) em uma única função de criação de clientes | Só rastreamento ativo. OpenTelemetry por camada Lambda. Powertools `Tracer` | Mostra cada chamada ao SDK como subsegmento e propaga o rastro da API ao consumidor pela SQS. A instrumentação atua sobre o cliente, sem depender do empacotamento | Q6 = B, Follow-up 1 = A |
| 7 | Cobertura | Vitest com `@vitest/coverage-v8`, 80% de linhas no global | Istanbul | Provedor padrão do Vitest, sem instrumentação extra | Q7 = B |
| 8 | Testes de propriedade (PBT-09) | `fast-check` com `@fast-check/vitest`, 100 execuções, semente aleatória, arquivo de configuração que lê `FC_SEED` | Fixar a semente no CI | A semente aleatória continua achando casos novos, e a semente impressa na falha mantém a reprodução | Q8 = A |
| 9 | Organização dos testes (PBT-10) | `*.test.ts` para exemplos, `*.property.test.ts` para propriedades | Mesmo arquivo com blocos `describe` | Separação clara por arquivo, e dá para rodar só um tipo | Q9 = A |
| 10 | CI | GitHub Actions, workflow de pull request com os gates do RNF-TST-06. Deploy manual | Workflow de deploy com OIDC | Playwright só existe na U7 e a conta AWS ainda não foi informada | Q10 = A |
| 11 | Auditoria de dependências | `pnpm audit --audit-level high` | Falha em qualquer nível | Evita travar pull requests por achados `low` e `moderate` em dependências de desenvolvimento | Q11 = A |
| 12 | Lint | `eslint` com `typescript-eslint` em `strict-type-checked` e `eslint-plugin-security`. `prettier` | Acrescentar `eslint-plugin-sonarjs` | `strict-type-checked` cobre `any` implícito. O `sonarjs` pode gerar ruído no domínio | Q12 = A |
| 13 | Ambientes | Um ambiente `dev` implantado. Parâmetro `stage` (`dev` ou `prod`) no CDK | Dois ambientes implantados | Conta única e volume de workshop. O `stage` mantém RF-73 verificável por síntese | Q1 = B |

## 3. Dependências por pacote

"U1" instala na criação do monorepo. As demais são adotadas agora e instaladas pela unidade que as usa.

| Pacote | Tipo | Instalada em | Uso |
|---|---|---|---|
| `typescript`, `turbo`, `vitest`, `@vitest/coverage-v8`, `fast-check`, `@fast-check/vitest`, `eslint`, `typescript-eslint`, `eslint-plugin-security`, `prettier` | dev (raiz) | U1 | Ferramentas do repositório |
| `aws-cdk-lib`, `constructs`, `aws-cdk` (CLI), `esbuild` | dev | U1 (`infra`) | CDK, síntese e empacotamento local das Lambdas (sem Docker), e teste de carga do bundle (NFR Design, P3 e P4) |
| `drizzle-orm`, `drizzle-kit`, `@aws-sdk/client-rds-data` | prod e dev | U1 (`packages/domain`) | Conexão e migrations |
| `aws-xray-sdk-core` | prod | U1 (`packages/domain`) | Função única de criação de clientes do AWS SDK |
| `aws-xray-sdk-core` | dev | U1 (`infra`) | Importado pelo fixture do teste de carga do bundle, para exercer o risco R1 (Code Generation da U1) |
| `tsx` | dev | U1 (`infra`, `packages/domain`) | Executa o app do CDK (`cdk.json`) e o `db:migrate` em TypeScript (Code Generation da U1, premissa 8) |
| `@aws-sdk/client-cloudformation` | dev | U1 (`packages/domain`) | O `db:migrate` lê as saídas do `DataStack`. Cliente criado pela fábrica em `shared/aws` (Code Generation da U1, premissa 8) |
| `@types/node`, `@eslint/js`, `globals` | dev (raiz) | U1 | Tipos do Node 22 e configuração do ESLint |
| `pino` | prod | U2 (`packages/domain/shared`) | Implementação do `Logger` |
| `zod`, `date-fns`, `date-fns-tz` | prod | U2 e U3 | Validação, datas |
| `pg`, `@testcontainers/postgresql` | dev | U3 | Testes de integração (executados em Build and Test) |
| `fastify`, `@fastify/aws-lambda`, `fastify-type-provider-zod`, `@aws-sdk/client-sqs` | prod | U4 | API e fila |
| `react`, `vite`, `@tanstack/react-router`, `@playwright/test` | prod e dev | U7 | Tela web e E2E |

## 4. Compatibilidade do ferramental de propriedades

Fonte: README do `@fast-check/vitest` (https://github.com/dubzzz/fast-check/blob/main/packages/vitest/README.md).

| `@fast-check/vitest` | `fast-check` | `vitest` | Node.js |
|---|---|---|---|
| 0.6 | `^4.1.0` ou `^5.0.0` | `^4.10.3` ou `^5.0.0` | 20.19 ou superior com Vitest 4. 22.12 ou superior com Vitest 5 ou fast-check 5 |
| 0.5 | `^4.1.0` ou `^5.0.0` | `^3.0.0` ou `^4.0.0` | 20.19 ou superior com Vitest 4 |

O Node.js 22 LTS atende as duas faixas. A U1 instala a linha mais recente do `@fast-check/vitest` e as versões de `fast-check` e `vitest` que ela aceita.

Reprodução de falhas: o `@fast-check/vitest` aceita a semente por `fc.configureGlobal({ seed })` ou por `test.prop(..., { seed, path })`. Não lê variável de ambiente por conta própria. O arquivo de configuração do Vitest da U1 lê `FC_SEED` e repassa a `fc.configureGlobal` (NFR-FND-13).

## 5. Verificação da PBT-09

> Atualização do NFR Design: `esbuild` entrou na lista da seção 3 como dependência de desenvolvimento do `infra`.

| Critério da PBT-09 | Atendido por |
|---|---|
| Framework selecionado e documentado em decisões de stack | Seção 2, linha 8 |
| Framework incluído como dependência | `fast-check` e `@fast-check/vitest` como `devDependencies` da raiz, instalados na U1 |
| Geradores personalizados para tipos de domínio | `fast-check` (`fc.record`, `fc.integer`, `fc.constantFrom`, `fc.letrec` e arbitraries próprios), construídos por cada unidade |
| Redução automática de contraexemplos (shrinking) | Nativa do `fast-check` |
| Reprodução por semente | Semente e caminho impressos na falha. `FC_SEED` relida pelo arquivo de configuração |
| Integração com o executor de testes | `@fast-check/vitest` (`test.prop`, `it.prop`) |
