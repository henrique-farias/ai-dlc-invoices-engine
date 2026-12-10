# Plano de Infrastructure Design: U1 `foundation`

Unidade: U1 `foundation`. Base: `construction/foundation/nfr-design/` (padrões P1 a P8, componentes LC-01 a LC-15), `nfr-requirements/`, `tech-env.md` e `unit-of-work.md`.

O Functional Design da U1 foi ignorado (sem regra de negócio), então esta etapa parte dos artefatos de NFR.

## Escopo desta etapa

A U1 entrega a base compartilhada de infraestrutura. Os recursos das demais unidades (API Gateway, SQS, Lambdas dos apps, Cognito, S3 e CloudFront, EventBridge Scheduler) ficam no Infrastructure Design de cada unidade.

| Recurso | Entrega na U1 | Observação |
|---|---|---|
| `DataStack` com Aurora Serverless v2 (PostgreSQL) e Data API | Sim | Q1 a Q3 |
| Segredo das credenciais do Aurora (Secrets Manager) | Sim | Q5 |
| Chave KMS do `stage` | Sim | Q4 |
| VPC do Aurora | Sim | Q6 |
| Saídas do stack e parâmetros do SSM | Sim | Q7 |
| Tópico SNS de alertas e alarmes do Aurora | Sim | Q8 |
| Construct `EngineFunction`, `StageConfig`, bundling | Sim, sem implantar Lambda | Já desenhados no NFR Design |
| Workflow `pr.yml` | Sim | Sem deploy (NFR-FND-18) |
| Lambdas, filas, APIs, Cognito, S3, CloudFront, Scheduler | Não | Unidades U4 a U8 |

## Fato verificado

A documentação da AWS (https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.Aurora_Fea_Regions_DB-eng.Feature.Data_API.html) lista a Data API para Aurora PostgreSQL Serverless v2 em `us-east-1` nas versões 16.1 ou superior, 17.4 ou superior e 18.3 ou superior (e também 15.3, 14.8 e 13.11 ou superiores).

## Decisões já tomadas (sem pergunta)

| Tema | Decisão | Origem |
|---|---|---|
| Região e conta | `us-east-1`. A conta vem de `CDK_DEFAULT_ACCOUNT` quando existir. Sem a variável (como no CI), o `synth` roda sem credenciais, com stacks sem conta fixa | `tech-env.md`, NFR-FND-15 |
| Implantação | Manual, com `cdk deploy`. Antes da primeira, `cdk bootstrap` uma vez por conta e região | NFR-FND-18 |
| Data API | Ligada no cluster (`enableDataApi`). O acesso das Lambdas é pelo endpoint HTTPS da AWS com IAM, sem estar dentro da VPC | `tech-env.md` |
| Banco | Banco `invoices`, usuário administrador `engine_admin` (senha gerada pelo Secrets Manager) | Escolha desta etapa |
| Topologia | Um cluster com uma instância de escrita Serverless v2, sem réplica de leitura | RNF-DES-02 (volume de workshop) |
| Acesso humano ao banco | Pela Data API (`aws rds-data execute-statement`) com IAM. Sem bastion e sem acesso público | RNF-SEG-06 |
| Logs das Lambdas | Criptografia padrão do CloudWatch Logs, sem chave KMS própria, porque o RNF-SEG-05 lista só Aurora, SQS e S3 | RNF-SEG-05 |
| Nome do projeto nos recursos | `card-invoice-engine`, seguido do `stage` (por exemplo, `card-invoice-engine-dev`) | Escolha desta etapa |
| Etiquetas (tags) | `Project=card-invoice-engine`, `Stage=<stage>`, `Unit=<unidade>` aplicadas pelo CDK | Escolha desta etapa |
| Composição dos stacks | Um app CDK em `infra/bin/app.ts`. Cada unidade acrescenta o seu stack. Os stacks recebem recursos de outros por propriedades (mesmo app) | Q7 = A do plano de unidades |

## Perguntas

Responda preenchendo a letra depois de cada `[Answer]:`. Se nenhuma opção servir, escolha "Other" e descreva.

## Question 1
Qual versão do Aurora PostgreSQL?

A) 16 (16.1 ou superior)

B) 17 (17.4 ou superior)

C) 18 (18.3 ou superior)

D) Other (please describe after [Answer]: tag below)

Recomendação: B. Todas as três têm Data API em `us-east-1`. A 17 tem suporte mais longo que a 16, e a 18 é a mais recente, com menos tempo de uso. Os testes de integração devem usar a mesma versão principal na imagem do Testcontainers.

[Answer]: B

## Question 2
Qual a capacidade do Aurora Serverless v2 (ACU) no ambiente `dev`?

A) Mínimo de 0,5 ACU e máximo de 2 ACU. O banco fica sempre ligado

B) Mínimo de 0 ACU (pausa automática) e máximo de 2 ACU

C) Mínimo de 0,5 ACU e máximo de 4 ACU

D) Other (please describe after [Answer]: tag below)

Recomendação: A. Com a pausa automática (B), a primeira chamada depois de uma pausa espera o banco retomar, o que ameaça o RNF-DES-01 (60 segundos) e não verifiquei como a Data API se comporta nesse caso. O custo da A é contínuo (0,5 ACU ligado o tempo todo). O máximo de 2 ACU basta para o volume de workshop.

[Answer]: A

## Question 3
Qual a política de backup e de exclusão do banco no `dev`? (O `prod` terá retenção de 7 dias, proteção contra exclusão ligada e retenção do cluster ao excluir o stack, pelo desenho, e não é implantado agora.)

A) Retenção de backup de 7 dias, proteção contra exclusão ligada, cluster mantido ao excluir o stack

B) Retenção de 1 dia, proteção desligada, cluster apagado junto com o stack, sem snapshot final

C) Retenção de 7 dias, proteção desligada, snapshot final ao excluir o stack

D) Other (please describe after [Answer]: tag below)

Recomendação: C. Permite desmontar o ambiente ao fim do workshop sem perder uma cópia, e a retenção de 7 dias cobre erros de migration durante o desenvolvimento.

[Answer]: B

## Question 4
Como organizar as chaves KMS (RNF-SEG-05)?

A) Uma chave gerenciada pelo cliente por `stage`, com rotação anual, criada no `DataStack` e usada por Aurora, SQS e S3 (e pelo segredo do Aurora e pelo tópico SNS)

B) Uma chave por serviço (Aurora, SQS, S3)

C) Chaves gerenciadas pela AWS (`aws/rds`, `aws/sqs`, `aws/s3`), sem chave própria

D) Other (please describe after [Answer]: tag below)

Recomendação: A. Uma política de chave e um alias para auditar. Custa uma chave por `stage`. A opção C é mais simples, mas não permite controlar a política de acesso à chave.

[Answer]: C

## Question 5
O segredo das credenciais do Aurora tem rotação automática?

A) Sem rotação. O segredo é gerado na criação e cifrado com a chave KMS (Q4)

B) Rotação automática a cada 30 dias

C) Other (please describe after [Answer]: tag below)

Recomendação: A. A rotação gerenciada do Aurora executa uma Lambda de rotação dentro da VPC, que precisa de uma saída de rede para o Secrets Manager (endpoint de VPC ou NAT). Isso adiciona custo e componentes para um ambiente de workshop, em que as Lambdas usam a Data API e não guardam a senha.

[Answer]: A

## Question 6
Como é a rede do Aurora?

A) Uma VPC nova com 2 zonas de disponibilidade e sub-redes isoladas (sem internet e sem NAT). O cluster não é público. As Lambdas ficam fora da VPC e usam a Data API

B) A VPC padrão da conta, com um grupo de sub-redes para o cluster

C) VPC nova com sub-redes públicas e privadas e NAT

D) Other (please describe after [Answer]: tag below)

Recomendação: A. A Data API dispensa conexão de rede entre a Lambda e o banco. Sem NAT, não há custo fixo de rede, e a superfície de exposição é mínima. A VPC padrão (B) mistura o projeto com outros recursos da conta.

[Answer]: B

## Question 7
Como as outras unidades e o comando `db:migrate` descobrem os identificadores do banco (ARN do cluster, ARN do segredo, nome do banco)?

A) Entre stacks do mesmo app CDK, por propriedades. Para o `db:migrate`, por saídas (outputs) do CloudFormation do `DataStack`, lidas com `DescribeStacks`. Sem cópia desses valores no SSM

B) Como em A, mais parâmetros no SSM sob `/card-invoice-engine/<stage>/db/...`

C) Other (please describe after [Answer]: tag below)

Recomendação: A. Evita duas fontes para o mesmo valor. O SSM continua usado para configuração das unidades seguintes (chave pública da Stark, deslocamento de fechamento), sob o prefixo `/card-invoice-engine/<stage>/`.

[Answer]: A

## Question 8
O que a U1 cria para alertas?

A) Um tópico SNS `alerts` por `stage`, cifrado com a chave KMS (Q4), com assinatura de e-mail opcional (parâmetro de contexto `alertEmail`), e dois alarmes do Aurora (capacidade no máximo por 15 minutos e uso de CPU alto). As unidades seguintes ligam os alarmes delas ao mesmo tópico

B) Só o tópico SNS, sem alarmes do Aurora

C) Nada. Cada unidade cria o seu tópico e os seus alarmes

D) Other (please describe after [Answer]: tag below)

Recomendação: A. O tópico é infraestrutura compartilhada (a DLQ da U4 e a métrica de latência vão usá-lo). Os alarmes do Aurora ficam com o banco. A chave KMS precisa de uma política que permita ao CloudWatch publicar no tópico, e o desenho trata disso.

[Answer]: B

## Pergunta de acompanhamento

Respostas lidas: Q1 = B, Q2 = A, Q3 = B, Q4 = C, Q5 = A, Q6 = B, Q7 = A, Q8 = B. Há uma contradição na Q6 e dois efeitos que decido sem perguntar.

### Contradição: Q6 = B (VPC padrão) contra o CI sem credenciais (NFR-FND-15)

Para usar a VPC padrão, o CDK precisa localizá-la com `Vpc.fromLookup({ isDefault: true })`. Essa busca exige conta e região fixas no stack e credenciais AWS no `cdk synth`, ou um arquivo `cdk.context.json` versionado com o resultado da busca. O plano de decisões sem pergunta assumia stacks sem conta fixa, para que o `synth` rode no GitHub Actions sem credenciais (NFR-FND-15). As duas coisas não cabem juntas sem um ajuste. A Q6 = A (VPC nova) não tem esse problema. Além disso, a VPC padrão pode não existir na conta.

### Follow-up Question 1
Como resolver a Q6?

A) Manter a VPC padrão. Versionar o `cdk.context.json` (gerado uma vez por quem tem credenciais) e informar o ID da conta ao CI por uma variável do repositório (`CDK_DEFAULT_ACCOUNT`), de modo que o `synth` use o resultado guardado, sem consulta à AWS

B) Manter a VPC padrão, sem busca automática: o ID da VPC e das sub-redes vêm de um arquivo de configuração por `stage` (`infra/config/dev.json`), importados com `Vpc.fromVpcAttributes`. O CI usa valores de exemplo para o `synth`

C) Voltar à opção A da Q6: criar uma VPC nova com 2 zonas e sub-redes isoladas, sem NAT. O `synth` roda sem credenciais e sem conta fixa

D) Other (please describe after [Answer]: tag below)

Recomendação: C. É a única que mantém o `synth` do CI sem credenciais e sem ID da conta no repositório, e não depende da VPC padrão existir. O custo extra é nenhum (VPC, sub-redes e grupo de segurança não têm custo fixo sem NAT). A opção A funciona, mas liga o CI ao ID da conta e a um arquivo de contexto que precisa ser atualizado.

[Answer]: A

### Efeitos que decido sem perguntar (revise se discordar)

| # | Efeito | Decisão |
|---|---|---|
| 1 | Q4 = C (chaves gerenciadas pela AWS) e Q8 = B (só o tópico SNS). Um tópico SNS cifrado com a chave gerenciada `aws/sns` não aceita publicação de alarmes do CloudWatch. O RNF-SEG-05 não lista o SNS | O tópico `alerts` não usa criptografia própria. As mensagens de alerta não carregam dados pessoais (NFR-FND-19) |
| 2 | Q4 = C e o S3 da U7. O CloudFront com controle de acesso à origem (OAC) não lê objetos cifrados com a chave gerenciada `aws/s3` | A U7 decide entre SSE-S3 (sem KMS) e uma chave própria, no Infrastructure Design dela. O RNF-SEG-05 cita KMS para o S3, então a U7 terá de justificar a escolha |
## Checklist do plano

- [x] Analisar os artefatos de NFR Design e o escopo da unidade
- [x] Criar o plano com perguntas (Q1 a Q8)
- [x] Coletar respostas (Q1 a Q8)
- [x] Analisar ambiguidades e contradições (1 contradição: Q6 contra o CI sem credenciais)
- [x] Responder o Follow-up 1 (A)
- [x] Gerar `aidlc-docs/construction/foundation/infrastructure-design/infrastructure-design.md`
- [x] Gerar `aidlc-docs/construction/foundation/infrastructure-design/deployment-architecture.md`
- [x] Gerar `aidlc-docs/construction/shared-infrastructure.md`
- [x] Apresentar a mensagem de conclusão e aguardar aprovação (aprovação pendente)

## Conformidade com extensões

| Extensão | Situação |
|---|---|
| Security Baseline | Desabilitada, não verificada. Os requisitos de segurança do `tech-env.md` seguem como normais |
| Resiliency Baseline | Desabilitada, não verificada |
| Property-Based Testing | N/A nesta etapa |
