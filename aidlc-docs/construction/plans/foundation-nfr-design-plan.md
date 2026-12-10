# Plano de NFR Design: U1 `foundation`

Unidade: U1 `foundation`. Base: `construction/foundation/nfr-requirements/nfr-requirements.md` (NFR-FND-01 a NFR-FND-25), `tech-stack-decisions.md` e os riscos R1 a R3 daquele documento.

Esta etapa traduz os requisitos em padrões e componentes lógicos. A configuração concreta dos recursos AWS (ACU do Aurora, KMS, SSM, rede, memória e tempo limite de cada Lambda) fica no Infrastructure Design da U1 e das unidades de cada app.

## Cobertura das categorias

| Categoria | Aplicável à U1? | Onde |
|---|---|---|
| Resiliência | Sim, na conexão com o banco e nas migrations | Q1, Q8 |
| Escala | Não. Volume de workshop (RNF-DES-02), sem requisito de escala | n/a |
| Desempenho | Parcialmente: empacotamento (arranque a frio) e medição dos 60 segundos | Q2, Q5, Q10 |
| Segurança | Sim: dados pessoais em log, configuração do banco | Q7, Q9 |
| Componentes lógicos | Sim: construct de Lambda, função de criação de clientes, esteira de tarefas | Q3, Q4, Q6 |

## Fatos verificados que afetam as perguntas

- A documentação do Lambda (https://docs.aws.amazon.com/lambda/latest/dg/services-xray.html) diz que a amostragem do X-Ray é de 1 requisição por segundo mais 5% das adicionais, e que a taxa não é configurável para as funções. A decisão de amostrar costuma vir do serviço a montante. Traces de produtores SQS se ligam automaticamente aos das Lambdas consumidoras.
- Consequência: com volume de dezenas a centenas de eventos, o rastreamento mostra só parte dos eventos. Não serve sozinho para medir o RNF-DES-01 (60 segundos). Isso motiva a Q10.

## Perguntas

Responda preenchendo a letra depois de cada `[Answer]:`. Se nenhuma opção servir, escolha "Other" e descreva.

## Question 1
Como tratar falhas transitórias do banco (timeout, limitação da Data API, banco retomando) na conexão criada pela U1?

A) Configurar o cliente `RDSDataClient` com o modo de repetição do SDK (`standard`, 3 tentativas) e mais nada. Falhas que sobram sobem como erro, e a SQS reentrega a mensagem (consumidor) ou a API responde 503 em `problem+json`

B) Repetição própria na função de criação do cliente, com recuo exponencial e jitter, só para uma lista de erros transitórios, além do SDK

C) Sem repetição no cliente. Toda falha sobe, e a SQS e o chamador decidem

D) Other (please describe after [Answer]: tag below)

Recomendação: A. O consumidor já tem reentrega e DLQ (RNF-CON-01), e a idempotência por `log.id` torna a reentrega segura. Uma segunda camada de repetição só duplica o comportamento.

[Answer]: A

## Question 2
Os clientes do AWS SDK v3 entram no bundle ou usam o SDK do runtime Lambda?

A) Entram no bundle (versões do `pnpm-lock.yaml`), sem externalizar `@aws-sdk/*`

B) Externalizar `@aws-sdk/*` e usar o SDK que o runtime `nodejs22.x` fornece (bundle menor)

C) Other (please describe after [Answer]: tag below)

Recomendação: A. A versão do SDK fica reproduzível e testada no CI. O bundle maior tem efeito pequeno no arranque a frio para o volume do projeto. Com B, a versão do SDK muda com o runtime, sem que o repositório controle.

[Answer]: A

## Question 3
Como o construct comum de Lambda (`EngineFunction` em `infra/`) lida com o risco R1 (ESM com dependências CommonJS)?

A) O construct define o formato ESM com um banner `createRequire` (`import { createRequire } from 'module'; const require = createRequire(import.meta.url);`) e extensão `.mjs`. Todas as Lambdas usam o construct, e nenhuma cria `NodejsFunction` direto

B) O construct emite CommonJS só para as Lambdas que têm dependência CommonJS problemática, e ESM para as demais

C) Other (please describe after [Answer]: tag below)

Recomendação: A. Um padrão único evita diferenças entre Lambdas. O banner é a correção usual para o erro "Dynamic require is not supported". A Q4 cobre o teste.

[Answer]: A

## Question 4
Como detectar cedo que um bundle ESM não carrega (R1)?

A) Um teste no Vitest empacota cada entrada de Lambda com o esbuild, no mesmo formato do construct, e a importa com o `node`, verificando que o módulo carrega sem erro. Roda no CI junto de `test`

B) Só o `cdk synth`. A falha de carregamento aparece no primeiro deploy

C) Other (please describe after [Answer]: tag below)

Recomendação: A. O `cdk synth` empacota, mas não carrega o bundle. Sem o teste, um erro de `require` só aparece na AWS.

[Answer]: A

## Question 5
Qual arquitetura de CPU das Lambdas no construct comum?

A) `arm64` (Graviton)

B) `x86_64`

C) Other (please describe after [Answer]: tag below)

Recomendação: A. Custo menor e desempenho igual ou melhor para código Node.js. Nenhuma dependência nativa prevista na stack.

[Answer]: A

## Question 6
Quanto tempo manter os logs das Lambdas no CloudWatch (construct comum)?

A) 14 dias

B) 30 dias

C) 7 dias

D) Other (please describe after [Answer]: tag below)

Recomendação: A. Cobre o ciclo de depuração do workshop sem acumular custo. Os logs não contêm dados pessoais (NFR-FND-19).

[Answer]: C

## Question 7
De onde a função de criação do cliente do banco lê a configuração (ARN do cluster, ARN do segredo, nome do banco)?

A) De variáveis de ambiente definidas pelo CDK. São identificadores, não segredos. As credenciais continuam no Secrets Manager e são lidas pela Data API

B) Do SSM Parameter Store, na inicialização da Lambda

C) Other (please describe after [Answer]: tag below)

Recomendação: A. Evita uma chamada ao SSM no arranque a frio. Atende NFR-FND-23, que veda segredo em variável de ambiente, e ARNs não são segredos.

[Answer]: A

## Question 8
Como aplicar as migrations do Drizzle ao Aurora? A Data API não roda localmente, e o `tech-env.md` não define o ponto de execução.

A) Um comando `pnpm db:migrate` (por `drizzle-orm` com o migrador da Data API), executado por quem faz o deploy, com credenciais AWS do `stage` escolhido. Sem recurso extra no CDK

B) Um recurso do CDK (custom resource ou Lambda de migração) que aplica as migrations no deploy

C) Os dois: comando para desenvolvimento e Lambda de migração para o deploy

D) Other (please describe after [Answer]: tag below)

Recomendação: A. O deploy é manual nesta fase (Q10 = A do NFR Requirements) e o volume é de workshop. Uma Lambda de migração adiciona IAM, empacotamento e um ponto de falha no deploy. A opção B pode entrar depois, se houver deploy automático.

[Answer]: A

## Question 9
Qual padrão impede dados pessoais nos logs (NFR-FND-19)?

A) Duas camadas: a interface `Logger` aceita só campos tipados e permitidos (por exemplo, `messageId`, `errorName`, `cardId`, `logId`, `invoiceId`), e o `redact` do `pino` remove `holderName`, o corpo do evento e o payload se aparecerem

B) Só o `redact` do `pino` com a lista de campos proibidos

C) Other (please describe after [Answer]: tag below)

Recomendação: A. A lista de proibidos falha com campos que ninguém previu. A lista de permitidos faz o compilador recusar o que não foi aprovado.

[Answer]: A

## Question 10
Como medir o RNF-DES-01 (lançamento visível em até 60 segundos), já que o X-Ray amostra só parte dos eventos?

A) Só o X-Ray. A medição vem dos traces amostrados

B) X-Ray para diagnóstico e uma métrica do CloudWatch por log em formato EMF (`EventToLedgerLatencyMs`, do `log.created` até a confirmação da transação), emitida pelo consumidor com o `pino`. A U1 define o padrão (função `emitMetric` no `shared`), e a U3 e a U4 o aplicam

C) Other (please describe after [Answer]: tag below)

Recomendação: B. A amostragem do Lambda é fixa em 1 por segundo mais 5% e não pode ser mudada, então a métrica cobre todos os eventos. O custo é uma função pequena no `shared`.

[Answer]: B

## Question 11
Como o Turborepo trata o cache das tarefas (R3)?

A) Cache para `typecheck`, `lint`, `format:check` e `test`. Sem cache para `synth` (depende do contexto do CDK e do `stage`) e para `audit` (depende da rede e do tempo)

B) Cache para todas as tarefas, com `inputs` e variáveis de ambiente declaradas para `synth` (`STAGE`, `cdk.json`) e `audit` (data)

C) Other (please describe after [Answer]: tag below)

Recomendação: A. `synth` é rápido e o risco de resultado antigo é maior que o ganho. `audit` precisa consultar o registro a cada execução.

[Answer]: A

## Checklist do plano

- [x] Analisar os requisitos de NFR da U1
- [x] Criar o plano com perguntas (Q1 a Q11)
- [x] Coletar respostas (Q1 a Q11)
- [x] Analisar ambiguidades e contradições (nenhuma)
- [x] Gerar `aidlc-docs/construction/foundation/nfr-design/nfr-design-patterns.md`
- [x] Gerar `aidlc-docs/construction/foundation/nfr-design/logical-components.md`
- [x] Apresentar a mensagem de conclusão e aguardar aprovação (aprovação pendente)

## Conformidade com extensões

| Extensão | Situação |
|---|---|
| Security Baseline | Desabilitada, não verificada |
| Resiliency Baseline | Desabilitada, não verificada |
| Property-Based Testing | Sem regra nesta etapa para a U1 (sem Functional Design, PBT-01 não se aplica). PBT-09 já cumprida no NFR Requirements |
