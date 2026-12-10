# Requisitos não funcionais: U1 `foundation`

Unidade: U1 `foundation`. Definição em `inception/application-design/unit-of-work.md`.
Fontes: `tech-env.md`, `requirements.md` (seção 6), `unit-of-work.md` e as respostas do `construction/plans/foundation-nfr-requirements-plan.md` (Q1 a Q12 e Follow-up 1).

O Functional Design foi ignorado para esta unidade (sem regra de negócio). Estes requisitos descrevem como o repositório, a base de infraestrutura e a esteira de qualidade devem se comportar. Eles valem para todas as unidades seguintes.

## 1. Resumo das decisões

| Tema | Decisão | Origem |
|---|---|---|
| Ambientes | Um ambiente `dev` implantado. O CDK aceita `stage` (`dev` ou `prod`). O `prod` não é implantado agora | Q1 = B |
| Orquestração | pnpm workspaces com Turborepo | Q2 = B |
| Formato de módulo | ESM. Lambdas empacotadas pelo esbuild via `NodejsFunction` | Q3 = A |
| Pacotes entre si | Pelo código-fonte (`src/index.ts`), sem build das bibliotecas | Q4 = A |
| Log | `pino` com `redact`, atrás da interface `Logger` | Q5 = A |
| Rastreamento | Rastreamento ativo das Lambdas mais `aws-xray-sdk-core` em uma função única de criação de clientes | Q6 = B, Follow-up 1 = A |
| Cobertura | v8, 80% de linhas no global. Limites de 100% por caminho entram nas U2 e U3 | Q7 = B |
| Propriedades | `fast-check` com `@fast-check/vitest`, 100 execuções, semente aleatória impressa na falha | Q8 = A |
| Separação dos testes | `*.test.ts` (exemplos) e `*.property.test.ts` (propriedades) | Q9 = A |
| CI | Só o workflow de pull request. Deploy manual até a U7 | Q10 = A |
| `pnpm audit` | Falha em `high` ou `critical` | Q11 = A |
| ESLint | `typescript-eslint` `strict-type-checked` e `eslint-plugin-security` | Q12 = A |

## 2. Requisitos

Cada requisito tem uma verificação. A coluna "Entrega" diz em que unidade o requisito é implementado.

### 2.1 Ambientes e implantação

| ID | Requisito | Origem | Verificação | Entrega |
|---|---|---|---|---|
| NFR-FND-01 | O CDK recebe o parâmetro `stage` (`dev` ou `prod`) e o propaga a todos os stacks. Só o `dev` é implantado | Q1 = B, RF-73 | `cdk synth` roda com `stage=dev` e `stage=prod` no CI | U1 (parâmetro e teste de síntese) |
| NFR-FND-02 | Com `stage=prod`, nenhum recurso de simulação existe (RF-73) | RF-73 | Teste de síntese que falha se o `SimulatorStack` existir em `prod` | U8 (o stack nasce na U8, e o teste acompanha) |
| NFR-FND-03 | Região `us-east-1`, conta única. Nenhum nome de recurso depende do `stage` de forma que dois stages colidam | `tech-env.md`, Q1 = B | Os nomes de recursos incluem o `stage` | U1 |

### 2.2 Repositório e qualidade de código

| ID | Requisito | Origem | Verificação | Entrega |
|---|---|---|---|---|
| NFR-FND-04 | pnpm workspaces com `pnpm-lock.yaml` versionado. Turborepo orquestra `typecheck`, `lint`, `format:check`, `test`, `synth` e `audit` | Q2 = B, `tech-env.md` | `pnpm turbo run <tarefa>` executa a tarefa em todos os pacotes. A segunda execução sem mudança vem do cache | U1 |
| NFR-FND-05 | TypeScript 5.x em modo `strict`, sem JavaScript puro em produção, sem `any` sem justificativa | RNF-MNT-01 | `tsc --noEmit` sem erros. A regra do ESLint (NFR-FND-08) bloqueia `any` explícito | U1 |
| NFR-FND-06 | Todo o monorepo usa ESM (`"type": "module"`) em Node.js 22 | Q3 = A | `package.json` de cada pacote com `type: module`. O bundle de cada Lambda é ESM | U1 |
| NFR-FND-07 | As Lambdas são empacotadas pelo esbuild via `NodejsFunction`, uma saída por Lambda, com mapas de origem | Q3 = A | `cdk synth` gera os bundles sem erro | U1 (configuração comum), unidades dos apps (uso) |
| NFR-FND-08 | ESLint com `typescript-eslint` em `strict-type-checked` e `eslint-plugin-security`. Prettier para formatação | Q12 = A, RNF-MNT-03 | `eslint` e `prettier --check` sem erros | U1 |
| NFR-FND-09 | Cada pacote do monorepo exporta o código-fonte (`exports` apontando para `src/index.ts`). Não há etapa de build das bibliotecas. `tsc --noEmit` valida os tipos | Q4 = A | Nenhum diretório `dist` de biblioteca no repositório. Vitest, esbuild e Vite resolvem os pacotes | U1 |

### 2.3 Testes

| ID | Requisito | Origem | Verificação | Entrega |
|---|---|---|---|---|
| NFR-FND-10 | Vitest com provedor de cobertura v8. Cobertura mínima global de 80% de linhas | RNF-TST-01, Q7 = B | O comando de cobertura falha abaixo de 80% | U1 |
| NFR-FND-11 | Limites de 100% em ciclo e parcelas são declarados pela unidade que cria o código: `cycles` na U2, `splitInstallments` e `allocateReversal` na U3 | RNF-TST-01, Q7 = B | Cada unidade acrescenta o seu limite com o código | U2, U3 |
| NFR-FND-12 | `fast-check` com `@fast-check/vitest` é dependência de desenvolvimento do monorepo. Cada propriedade roda 100 vezes, com semente aleatória | PBT-09, Q8 = A | `package.json` lista as duas dependências. Um teste de propriedade de exemplo roda com `vitest` | U1 |
| NFR-FND-13 | A falha de uma propriedade mostra a semente e o caminho do contraexemplo. Um arquivo de configuração do Vitest lê a variável `FC_SEED` e, se existir, repassa a semente a `fc.configureGlobal`, para reproduzir uma falha | PBT-09, Q8 = A | Teste do arquivo de configuração: com `FC_SEED` definida, duas execuções geram a mesma sequência | U1 |
| NFR-FND-14 | Testes de exemplo ficam em `*.test.ts` e testes de propriedade em `*.property.test.ts`, na mesma pasta do código. Propriedade nunca é o único teste de um caminho crítico | PBT-10, Q9 = A | A configuração do Vitest inclui os dois padrões. Revisão de código confere os pares | U1 (configuração), todas as unidades (uso) |

### 2.4 Integração contínua

| ID | Requisito | Origem | Verificação | Entrega |
|---|---|---|---|---|
| NFR-FND-15 | O workflow de pull request executa `tsc --noEmit`, ESLint, `prettier --check`, Vitest com cobertura, `pnpm audit` e `cdk synth` | RNF-TST-06, Q10 = A | O workflow roda a cada pull request e bloqueia o merge em caso de falha. O `cdk synth` usa a variável de repositório `CDK_DEFAULT_ACCOUNT` e o `cdk.context.json` versionado, sem credenciais AWS (ver Infrastructure Design) | U1 |
| NFR-FND-16 | `pnpm audit` falha com vulnerabilidades `high` ou `critical` (`--audit-level high`) | RNF-SEG-08, Q11 = A | O comando retorna código diferente de zero nesses níveis | U1 |
| NFR-FND-17 | O CI usa a versão do Node.js 22 e a versão do pnpm fixadas no repositório, e guarda em cache o armazenamento do pnpm e o cache do Turborepo | Q2 = B | O workflow lê as versões do repositório. A segunda execução reaproveita o cache | U1 |
| NFR-FND-18 | Não há workflow de deploy nesta unidade. O deploy é manual (`cdk deploy`) até a U7 criar o Playwright | Q10 = A | Ausência do arquivo de deploy em `.github/workflows` | U1 |

### 2.5 Observabilidade e privacidade

| ID | Requisito | Origem | Verificação | Entrega |
|---|---|---|---|---|
| NFR-FND-19 | Logs estruturados em JSON com `pino`, atrás da interface `Logger` do `shared`. O `redact` cobre campos de dados pessoais (`holderName`, o corpo do evento e o payload do webhook) | Q5 = A, RNF-CON-03, `tech-env.md` (dados pessoais) | Teste unitário: um registro com `holderName` sai sem o valor | U2 (o `Logger` nasce no `shared`). A U1 fixa a decisão e a dependência |
| NFR-FND-20 | Todas as Lambdas têm rastreamento ativo do X-Ray, ligado por um construct ou função comum do CDK | Q6 = B, RNF-CON-03 | `cdk synth` mostra `TracingConfig: Active` em cada Lambda | U1 (construct comum), unidades dos apps (uso) |
| NFR-FND-21 | Todo cliente do AWS SDK v3 (RDS Data API, SQS, Secrets Manager, SSM) é criado por uma única função em `packages/domain/src/shared`, que o envolve com `captureAWSv3Client` do `aws-xray-sdk-core`. Nenhum módulo cria cliente do SDK por conta própria | Q6 = B, Follow-up 1 = A | Teste: a função de criação devolve cliente instrumentado. Regra do ESLint ou revisão proíbe `new SQSClient` fora dela | U1 (função e cliente da Data API), demais unidades (uso) |
| NFR-FND-22 | Fora do Lambda (testes, CLI, scripts), a instrumentação do X-Ray não pode causar erro. A variável `AWS_XRAY_CONTEXT_MISSING` fica em `IGNORE_ERROR` ou `LOG_ERROR` nesses contextos | Follow-up 1 = A | Testes unitários e o CLI executam sem erro de contexto ausente | U1 |

### 2.6 Segurança

| ID | Requisito | Origem | Verificação | Entrega |
|---|---|---|---|---|
| NFR-FND-23 | Nenhum segredo em código, variáveis de ambiente em texto puro ou logs. As credenciais do Aurora ficam no Secrets Manager, e a conexão recebe só os identificadores (ARN do segredo, ARN do cluster e nome do banco) | RNF-SEG-03 | Revisão do `shared/db` e do `DataStack`. O ESLint com `eslint-plugin-security` roda no CI | U1 |
| NFR-FND-24 | Conformidade com OWASP Top 10 e LGPD segue como requisito normal. A extensão Security Baseline está desabilitada e não é verificada | RNF-SEG-07, extensões | n/a | todas |

### 2.7 Desempenho, escala e disponibilidade

A U1 não define requisitos próprios nessas categorias.

| Categoria | Situação |
|---|---|
| Desempenho | RNF-DES-01 (60 segundos entre o webhook e a fatura) pertence às U4 e U3. A instrumentação do X-Ray (NFR-FND-20 e NFR-FND-21) permite medi-lo |
| Escala | RNF-DES-02: volume de workshop, sem requisito de escala nem teste de carga |
| Disponibilidade | Sem requisito além do volume de workshop. ACU mínimo e máximo, backup e proteção contra exclusão do Aurora ficam no Infrastructure Design da U1 |

### 2.8 Usabilidade do repositório

| ID | Requisito | Origem | Verificação | Entrega |
|---|---|---|---|---|
| NFR-FND-25 | Documentação em português (Brasil). Código e identificadores em inglês. Um `README.md` na raiz descreve os comandos de instalação, `typecheck`, `lint`, `test` e `synth` | RNF-USA-01 | O `README.md` existe e os comandos funcionam | U1 |

## 3. Decisões derivadas

Estas escolhas decorrem das respostas e dos exemplos do `tech-env.md`. Podem ser alteradas na revisão.

| # | Decisão | Motivo |
|---|---|---|
| 1 | O TypeScript usa `noUncheckedIndexedAccess` | Os exemplos do `tech-env.md` usam `installments[i]!`, o que pressupõe a opção |
| 2 | O Node.js 22 e a versão do pnpm ficam fixados no repositório (`engines`, `packageManager`) | Uma versão só entre máquinas e CI (NFR-FND-17) |
| 3 | A resolução de módulos do TypeScript é `Bundler` | Os pacotes exportam `src/index.ts` sem extensão de arquivo, e o esbuild, o Vite e o Vitest os resolvem (Q4 = A) |
| 4 | O arquivo de configuração do Vitest lê `FC_SEED` | O `@fast-check/vitest` aceita a semente por `fc.configureGlobal` ou por parâmetro, e não por variável de ambiente (NFR-FND-13) |

## 4. Riscos

| # | Risco | Efeito | Mitigação |
|---|---|---|---|
| R1 | O esbuild gerando ESM com dependências CommonJS (por exemplo `aws-xray-sdk-core` e `pino`) pode falhar com "Dynamic require is not supported" | A Lambda falha na inicialização | Definir no NFR Design um banner de `createRequire` no empacotamento, e um teste de fumaça que carrega o bundle com `node` |
| R2 | O `aws-xray-sdk-core` está em modo de manutenção (só correções de segurança desde 25/02/2026) | Sem recursos novos. Migração futura para OpenTelemetry | Instrumentação concentrada em uma função (NFR-FND-21). A troca é pontual |
| R3 | O Turborepo guarda em cache resultados que dependem de arquivos fora das entradas declaradas (por exemplo, o contexto do CDK) | Resultado antigo em `synth` | Declarar `inputs` e variáveis de ambiente na configuração da tarefa (NFR Design) |

## 5. Itens carregados para as próximas etapas

| Item | Etapa |
|---|---|
| Padrão de empacotamento ESM (banner, externos, tamanho do bundle) e teste de fumaça | U1, NFR Design |
| Configuração das tarefas do Turborepo (`inputs`, `outputs`, ordem) | U1, NFR Design |
| Construct comum de Lambda (rastreamento ativo, Node.js 22, ESM, memória, tempo limite, logs) | U1, NFR Design e Infrastructure Design |
| Aurora Serverless v2 (ACU, backup, proteção), KMS, SSM, Secrets Manager, rede | U1, Infrastructure Design |
| Convenção para testes de integração (`*.integration.test.ts`) e sua execução | U1, Code Generation (ver também Build and Test, Q8 = B do plano de unidades) |
| Limites de 100% de cobertura de ciclo e parcelas | U2 e U3 |

## 6. Conformidade com extensões

| Extensão | Situação |
|---|---|
| Security Baseline | Desabilitada, não verificada |
| Resiliency Baseline | Desabilitada, não verificada |
| PBT-09 (seleção do framework) | Atendida: `fast-check` com `@fast-check/vitest`, documentado em `tech-stack-decisions.md` e incluído como dependência na U1. Suporta geradores próprios, redução automática (shrinking), semente reproduzível (NFR-FND-13) e integração com o Vitest |
| PBT-10 (estratégia complementar) | Preparada: arquivos separados (NFR-FND-14) |
| PBT-01 | Não se aplica (sem Functional Design). Fica nas U2 a U5 |
| PBT-02 a PBT-08 | N/A nesta etapa. Aplicam-se em Code Generation e Build and Test |
