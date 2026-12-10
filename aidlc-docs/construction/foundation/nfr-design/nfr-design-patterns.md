# Padrões de NFR Design: U1 `foundation`

Base: `construction/foundation/nfr-requirements/` (NFR-FND-01 a NFR-FND-25), `tech-stack-decisions.md` e as respostas Q1 a Q11 do `construction/plans/foundation-nfr-design-plan.md`.

Esta etapa define padrões. Os componentes que os implementam estão em `logical-components.md`. A configuração concreta dos recursos AWS fica no Infrastructure Design.

## 1. Resumo das decisões

| Tema | Decisão | Origem |
|---|---|---|
| Falha transitória do banco | Repetição padrão do SDK (`standard`, 3 tentativas). O restante sobe como erro. A SQS reentrega no consumidor e a API responde 503 | Q1 = A |
| SDK da AWS | Dentro do bundle, sem externalizar `@aws-sdk/*` | Q2 = A |
| Lambdas | Um único construct, `EngineFunction`, com ESM e banner `createRequire` | Q3 = A |
| Teste do bundle | Teste no Vitest que empacota e carrega cada entrada de Lambda com `node` | Q4 = A |
| CPU | `arm64` | Q5 = A |
| Retenção de logs | 7 dias | Q6 = C |
| Configuração do banco | Variáveis de ambiente do CDK, com ARNs e nome do banco | Q7 = A |
| Migrations | Comando manual `pnpm db:migrate` | Q8 = A |
| Dados pessoais em log | Duas camadas: contexto tipado e permitido, mais `redact` | Q9 = A |
| Latência de 60 segundos | X-Ray para diagnóstico, mais uma métrica EMF por evento | Q10 = B |
| Cache do Turborepo | Em `typecheck`, `lint`, `format:check` e `test`. Sem cache em `synth` e `audit` | Q11 = A |

## 2. Padrões

### P1. Cliente do banco com repetição do SDK e falha explícita (Q1, Q7)

**Problema.** A Data API pode falhar por timeout, limitação de taxa ou banco indisponível por instantes. O sistema precisa tolerar isso sem perder evento e sem duplicar lançamento.

**Padrão.**
- `createDb()` cria o `RDSDataClient` por `createRdsDataClient()` (P2) com `retryMode: 'standard'` e `maxAttempts: 3`.
- O Drizzle recebe o cliente, o ARN do cluster, o ARN do segredo e o nome do banco.
- A configuração vem de variáveis de ambiente definidas pelo CDK: `DB_CLUSTER_ARN`, `DB_SECRET_ARN` e `DB_NAME`. São identificadores, não segredos. `loadDbConfig(env)` valida a presença e falha com a lista dos nomes que faltam, sem imprimir valores.
- O cliente é criado uma vez por ambiente de execução (escopo do módulo, de forma preguiçosa) e reaproveitado entre invocações.
- A camada de acesso não repete por conta própria. Falhas que sobram sobem ao chamador.

**Quem trata a falha.**

| Chamador | Comportamento |
|---|---|
| Consumidor da SQS (U4) | Devolve `batchItemFailures`. A SQS reentrega e, esgotadas as tentativas, envia à DLQ. A idempotência por `log.id` torna a reentrega segura |
| API de consulta (U6) | Responde `503` em `application/problem+json` |
| Job de fechamento (U5) | A falha de uma fatura não impede as outras. A reexecução é segura |
| CLI e scripts | Falham com código de saída diferente de zero |

**Teste.** Os testes de integração usam o driver `pg` com o mesmo esquema (RNF-TST-02). O tipo `Db` precisa aceitar os dois drivers.

### P2. Fábrica única de clientes do AWS SDK com rastreamento (Q6 do NFR Requirements, Follow-up 1 = A)

**Problema.** O X-Ray só mostra as chamadas ao SDK se o cliente for instrumentado. Instrumentar cada cliente à mão deixa lacunas.

**Padrão.**
- `packages/domain/src/shared/aws` exporta uma função por cliente: `createRdsDataClient`, `createSqsClient`, `createSecretsManagerClient`, `createSsmClient`. Cada uma aplica `retryMode: 'standard'`.
- Dentro do Lambda, detectado por `AWS_LAMBDA_FUNCTION_NAME`, a função envolve o cliente com `captureAWSv3Client` do `aws-xray-sdk-core`. Fora do Lambda, devolve o cliente puro.
- Nenhum módulo importa `@aws-sdk/client-*` para criar cliente. A regra `@typescript-eslint/no-restricted-imports`, com `allowTypeImports`, proíbe a importação de valores desses pacotes fora de `shared/aws`.
- Nos testes e no CLI, `AWS_XRAY_CONTEXT_MISSING` fica em `IGNORE_ERROR`, definido no arquivo de configuração do Vitest e nos scripts (NFR-FND-22).
- A troca futura por OpenTelemetry altera só esta pasta (risco R2).

**Propagação do rastro.** O produtor SQS (a API) usa o cliente instrumentado. A documentação do Lambda informa que traces de produtores SQS se ligam automaticamente aos das Lambdas consumidoras.

### P3. Empacotamento ESM padronizado (Q2, Q3, Q5, Q6)

**Problema.** O esbuild gerando ESM com dependências CommonJS (por exemplo `aws-xray-sdk-core` e `pino`) pode falhar com "Dynamic require is not supported" (risco R1).

**Padrão.** Todas as Lambdas usam o construct `EngineFunction`, que usa um objeto de opções de empacotamento único (`lambdaBundling`).
- Runtime `nodejs22.x`, arquitetura `arm64`, formato ESM, alvo `node22`, mapas de origem ligados, `NODE_OPTIONS=--enable-source-maps`.
- Banner com `import { createRequire } from 'module'; const require = createRequire(import.meta.url);`.
- `externalModules: []` explícito. O padrão do `NodejsFunction` externaliza `@aws-sdk/*`, e a decisão da Q2 = A é incluir o SDK no bundle.
- `mainFields: ['module', 'main']`.
- Rastreamento ativo (`tracing: ACTIVE`) em toda função (NFR-FND-20).
- Grupo de logs criado pelo construct (`logGroup`), com retenção de 7 dias, e não pela propriedade `logRetention`, que cria uma Lambda auxiliar e é obsoleta.
- Uma role IAM por função (RNF-SEG-06). O construct não concede acesso por padrão. Cada stack concede só o que a função precisa.
- O handler do módulo de entrada não cria conexões no escopo do módulo. O composition root é criado de forma preguiçosa na primeira invocação, o que também permite carregar o módulo em testes.

A extensão do arquivo gerado (`.mjs`) e o nome do handler são confirmados no Code Generation contra a versão do `aws-cdk-lib` instalada.

### P4. Teste de carga do bundle (Q4)

**Problema.** O `cdk synth` empacota, mas não carrega o bundle. Um erro de `require` só apareceria na AWS.

**Padrão.**
- Um registro (`lambdaEntries`) lista os módulos de entrada de cada Lambda, com os arquivos de cada unidade.
- Um teste do Vitest, em `infra/`, percorre o registro, empacota cada entrada com `esbuild.build` usando o mesmo `lambdaBundling` (fonte única), grava em diretório temporário e carrega o arquivo em um processo `node` filho. O teste passa se o módulo carrega sem erro e exporta o `handler`.
- O teste roda no CI com `test`. A unidade que cria uma Lambda registra a entrada.
- O `esbuild` é dependência de desenvolvimento do `infra`. É também o que o `NodejsFunction` usa localmente, sem Docker.

### P5. Migrations versionadas e executadas por comando (Q8)

**Padrão.**
- O Drizzle gera arquivos SQL versionados em `packages/domain/drizzle/` com `drizzle-kit generate`. Não se usa `drizzle-kit push`.
- `pnpm db:migrate --stage <stage>` aplica as migrations pelo migrador da Data API do `drizzle-orm`, com credenciais AWS de quem executa. A configuração do banco (os três identificadores da P1) vem das saídas do `DataStack` para o `stage` escolhido.
- As migrations só avançam. Não há reversão automática. Um erro se corrige com uma nova migration.
- O migrador guarda o histórico no banco, e a segunda execução sem mudança não altera nada.
- Os testes de integração aplicam os mesmos arquivos SQL com o migrador do driver `pg`, de modo que o esquema testado é o implantado.
- Ordem de uso, documentada no `README.md`: `cdk deploy` do `DataStack`, depois `pnpm db:migrate`, depois os demais stacks.

### P6. Log sem dados pessoais, em duas camadas (Q9)

**Padrão.**
- Camada 1 (compilador): a interface `Logger` recebe o contexto como `LogContext`, um tipo com campos fixos e permitidos. O conjunto inicial: `messageId`, `errorName`, `errorCode`, `logId`, `eventType`, `cardId`, `customerId`, `invoiceId`, `entryId`, `durationMs`, `count`, `stage`. A lista final é fechada no Code Generation da U2. Chave fora do tipo não compila.
- Camada 2 (execução): `redact` do `pino` remove, se aparecerem, `holderName`, `event`, `purchase`, `payload`, `body`, `rawBody` e `authorization` (incluindo caminhos aninhados). O valor vira `[REDACTED]`.
- Erros: só `errorName` e `errorCode`. A mensagem do erro não é registrada, porque pode conter dados.
- Os identificadores permitidos seguem `tech-env.md` (só `cardId` e `cardEnding`).
- A interface e a implementação ficam na U2 (`shared`). Esta etapa fixa o padrão, e a U1 só instala a decisão na documentação.

**Teste.** Um registro com `holderName` no contexto não compila. Em teste de execução, o campo é removido pela camada 2.

### P7. Métrica por evento para medir os 60 segundos (Q10)

**Problema.** A amostragem do Lambda no X-Ray é de 1 requisição por segundo mais 5% das adicionais e não é configurável. Com volume de workshop, o X-Ray não cobre todos os eventos.

**Padrão.**
- `emitMetric({ name, value, unit, dimensions })` (em `shared/observability`) escreve uma linha JSON no formato EMF (Embedded Metric Format) na saída padrão. O CloudWatch converte a linha em métrica. O writer é injetável, para teste.
- Namespace `CardInvoiceEngine`, dimensão `Stage`.
- Métrica inicial: `IngestToLedgerLatencyMs`, em milissegundos. O consumidor (U4, com a U3) a emite depois da confirmação da transação do evento. O valor é o instante da confirmação menos o atributo `SentTimestamp` da mensagem SQS.
- O alarme sobre a métrica (por exemplo, p95 acima de 60 000 ms) é definido no Infrastructure Design da U4.

**Ajuste em relação à pergunta.** A Q10 descrevia a métrica a partir do `log.created`. O RNF-DES-01 mede "após a chegada do webhook", e o `SentTimestamp` (relógio da AWS, gravado quando a API enfileira) é a melhor aproximação disso. O `log.created` vem do relógio da Stark e inclui o atraso até o webhook. O `emitMetric` escreve direto na saída padrão e não passa pelo `Logger` da P6, porque o contexto permitido do `Logger` não aceita a chave `_aws`. Se preferir a métrica a partir de `log.created`, é uma troca de um campo.

### P8. Esteira de tarefas e cache (Q11, risco R3)

**Padrão.** `turbo.json` define as tarefas.

| Tarefa | Cache | Entradas e observações |
|---|---|---|
| `typecheck` | Sim | `tsc --noEmit` por pacote. O hash inclui os pacotes internos de que o pacote depende |
| `lint` | Sim | ESLint com `projectService` (tipos). Entradas: código, configuração do ESLint e `tsconfig` |
| `format:check` | Sim | Prettier |
| `test` | Sim | Vitest. Declara `FC_SEED` e `AWS_XRAY_CONTEXT_MISSING` como variáveis de ambiente do hash |
| `synth` | Não | Depende do contexto do CDK e do `stage` |
| `audit` | Não | Depende da rede e do dia |
| `db:migrate` | Não | Tem efeito colateral. Fora da esteira do Turborepo |

- O CI guarda em cache o armazenamento do pnpm e a pasta de cache do Turborepo (NFR-FND-17).
- **Consequência com os testes de propriedade.** Um acerto de cache em `test` significa que o pacote não roda de novo, então a propriedade não ganha semente nova. O código não mudou, e o ganho do teste de propriedade vem de código novo. Para sementes novas a cada execução, o CI roda `test` com `--force`.
- **Verificação no Code Generation:** a segunda execução sem alteração acerta o cache, e uma alteração em `packages/domain` invalida `typecheck` e `test` dos apps que a usam.

## 3. Rastreabilidade

| Requisito | Padrão |
|---|---|
| NFR-FND-01, 03 | P3 (nomes e `stage` no construct) e `StageConfig` (logical-components LC-04) |
| NFR-FND-04, 17 | P8 |
| NFR-FND-06, 07 | P3, P4 |
| NFR-FND-09 | P3 (`mainFields`) e `moduleResolution: Bundler` |
| NFR-FND-12 a 14 | `vitest.setup.ts` (logical-components LC-11) |
| NFR-FND-15, 16 | P8 e `pr.yml` (LC-14) |
| NFR-FND-19 | P6 |
| NFR-FND-20 | P3 |
| NFR-FND-21, 22 | P2 |
| NFR-FND-23 | P1 (variáveis de ambiente com identificadores) |
| RNF-CON-04 | P5 |
| RNF-DES-01 | P7 |
| RNF-CON-01 | P1 (consumidor) |

## 4. Riscos

| # | Risco | Situação |
|---|---|---|
| R1 | ESM com dependências CommonJS | Mitigado por P3 (banner) e P4 (teste de carga) |
| R2 | `aws-xray-sdk-core` em modo de manutenção | Mitigado por P2 (troca em um só lugar) |
| R3 | Cache do Turborepo com resultado antigo | Mitigado por P8 (sem cache em `synth` e `audit`) |
| R4 | A Data API se comporta diferente do driver `pg` usado nos testes (transações, limite de resposta de 1 MB, serialização de tipos) | Aberto. Os testes locais não cobrem a Data API. Validar no `dev` em Build and Test, com um roteiro de verificação da conexão e de uma transação |
| R5 | Cache de `test` com semente aleatória reduz a busca de casos novos | Aceito (P8). O CI usa `--force` se a equipe preferir |

## 5. Itens carregados para o Infrastructure Design da U1

| Item | Observação |
|---|---|
| Saídas do `DataStack` | ARN do cluster, ARN do segredo e nome do banco, consumidos por `db:migrate` e pelas variáveis de ambiente das Lambdas (P1, P5) |
| ACU mínimo e máximo, backup e proteção contra exclusão do Aurora | Itens do Infrastructure Design |
| ~~KMS para Aurora, SQS, S3 e grupos de logs~~ | Substituído no Infrastructure Design (Q4 = C): chaves gerenciadas pela AWS, sem chave própria |
| Concessão de acesso à Data API por função | Permissões `rds-data:*` necessárias, `secretsmanager:GetSecretValue` e uso da chave KMS |
| Propagação da decisão de amostragem pelo HTTP API do API Gateway | Não verificada. Validar no Infrastructure Design da U4 |
| Alarme da métrica `IngestToLedgerLatencyMs` | U4 |
