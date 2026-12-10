# Infrastructure Design: U1 `foundation`

Base: `construction/plans/foundation-infrastructure-design-plan.md` (Q1 a Q8 e Follow-up 1), `nfr-design/` (padrões P1 a P8, componentes LC-01 a LC-15) e `tech-env.md`.

## 1. Decisões

| Tema | Decisão | Origem |
|---|---|---|
| Região e conta | `us-east-1`. Conta de `CDK_DEFAULT_ACCOUNT` | `tech-env.md`, Follow-up 1 = A |
| Engine | Aurora PostgreSQL 17 (17.4 ou superior, com Data API em `us-east-1`) | Q1 = B |
| Capacidade (`dev`) | Aurora Serverless v2, 0,5 a 2 ACU, sempre ligado | Q2 = A |
| Backup e exclusão (`dev`) | Retenção de 1 dia, sem proteção contra exclusão, cluster apagado com o stack, sem snapshot final | Q3 = B |
| Criptografia | Chaves gerenciadas pela AWS (`aws/rds`, `aws/secretsmanager`, e `aws/sqs` nas unidades seguintes). Sem chave KMS própria | Q4 = C |
| Segredo do banco | Gerado pelo Secrets Manager, sem rotação | Q5 = A |
| Rede | VPC padrão da conta, localizada com `Vpc.fromLookup` e o resultado versionado em `cdk.context.json` | Q6 = B, Follow-up 1 = A |
| Descoberta dos identificadores | Propriedades entre stacks do mesmo app. Saídas do CloudFormation para o `db:migrate`. Sem cópia no SSM | Q7 = A |
| Alertas | Um tópico SNS `alerts` por `stage`, sem alarmes do Aurora | Q8 = B |
| Topologia | Um cluster, uma instância de escrita Serverless v2, sem réplica | Plano (sem pergunta) |
| Banco e usuário | Banco `invoices`, usuário `engine_admin` | Plano (sem pergunta) |

## 2. Mapeamento dos componentes lógicos para a AWS

| Componente | Serviço AWS | Recurso |
|---|---|---|
| LC-05 `DataStack` | Amazon Aurora PostgreSQL Serverless v2 | Cluster `card-invoice-engine-<stage>-db`, uma instância de escrita Serverless v2, Data API ligada, banco `invoices` |
| LC-05 `DataStack` | AWS Secrets Manager | Segredo com as credenciais de `engine_admin`, gerado na criação do cluster |
| LC-05 `DataStack` | Amazon EC2 (rede) | Grupo de sub-redes do Aurora nas sub-redes da VPC padrão. Grupo de segurança sem regra de entrada |
| LC-05 `DataStack` | Amazon SNS | Tópico `card-invoice-engine-<stage>-alerts`, sem criptografia própria. Assinatura de e-mail só se o contexto `alertEmail` existir |
| LC-05 `DataStack` | AWS CloudFormation | Saídas: `DbClusterArn`, `DbSecretArn`, `DbName`, `AlertsTopicArn` |
| LC-01 `EngineFunction` | AWS Lambda | Nenhum recurso nesta unidade. O construct é usado pelas U4 a U8 |
| LC-04 `StageConfig` | n/a | Define o `stage` e os nomes |
| LC-06 `createDb` | RDS Data API, Secrets Manager | Chamadas HTTPS autenticadas por IAM. A Lambda não precisa estar na VPC |
| LC-10 migrations | RDS Data API, CloudFormation | `pnpm db:migrate` lê as saídas do `DataStack` e aplica as migrations pela Data API |
| LC-14 `pr.yml` | GitHub Actions | Sem credenciais AWS. Usa a variável de repositório `CDK_DEFAULT_ACCOUNT` e o `cdk.context.json` versionado |

## 3. `DataStack`

### 3.1 Configuração por `stage`

| Propriedade | `dev` (implantado) | `prod` (desenhado, não implantado) |
|---|---|---|
| Versão do engine | Aurora PostgreSQL 17.4 ou superior | igual |
| ACU mínimo e máximo | 0,5 e 2 | 0,5 e 2 (revisar ao planejar o `prod`) |
| Retenção de backup | 1 dia | 7 dias |
| Proteção contra exclusão | Desligada | Ligada |
| Política de remoção do cluster | `DESTROY`, sem snapshot final | `RETAIN` |
| Acesso público | Desligado | Desligado |
| Criptografia em repouso | Ligada, chave `aws/rds` | Ligada, chave `aws/rds` |

### 3.2 Cluster

- Engine: `AuroraPostgresEngineVersion.of('17.4', '17')`, ou uma versão posterior da linha 17, conferida contra a tabela de versões da Data API (https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.Aurora_Fea_Regions_DB-eng.Feature.Data_API.html). A versão fica em uma constante única.
- Instância de escrita Serverless v2 (`ClusterInstance.serverlessV2`), `serverlessV2MinCapacity: 0.5`, `serverlessV2MaxCapacity: 2`.
- `enableDataApi: true`, `defaultDatabaseName: 'invoices'`, credenciais geradas para `engine_admin`.
- `storageEncrypted: true` com a chave padrão `aws/rds`.
- `publiclyAccessible: false`, definido de forma explícita. A VPC padrão tem sub-redes públicas, e o CDK assume acesso público quando as sub-redes são públicas (confirmar na versão instalada do `aws-cdk-lib`). Sem regra de entrada no grupo de segurança. A Data API não usa o grupo de segurança.
- A imagem do Testcontainers dos testes de integração usa a mesma linha principal (`postgres:17`).

### 3.3 Rede

- A VPC vem de `Vpc.fromLookup(this, 'Vpc', { isDefault: true })`. O stack precisa de `env` com conta e região: `region: 'us-east-1'` e `account: process.env.CDK_DEFAULT_ACCOUNT`.
- O resultado da busca é guardado em `cdk.context.json`, versionado no repositório. Quem tem credenciais AWS gera o arquivo uma vez, com `cdk synth` local, e faz commit. No CI, o `synth` usa o arquivo e não consulta a AWS.
- Se a chave da VPC não estiver no `cdk.context.json` e não houver credenciais, o `synth` falha. O CI trata a falha com uma mensagem que orienta a gerar e versionar o arquivo.
- O arquivo contém o ID da conta, o ID da VPC e os IDs das sub-redes. Não são segredos, mas identificam a conta. Se o repositório for público, avaliar isso antes do primeiro commit.
- O Aurora usa as sub-redes da VPC padrão (públicas), com acesso público desligado e sem regra de entrada. As Lambdas não entram na VPC.
- Se a VPC padrão não existir na conta, o `cdk synth` falha na busca. A conta precisa ter uma VPC padrão (a AWS permite recriá-la pelo console ou pela CLI).

### 3.4 Segredo

- Gerado pelo Secrets Manager com a chave padrão `aws/secretsmanager`, sem rotação (Q5 = A).
- O ARN do segredo vai para as Lambdas pela variável `DB_SECRET_ARN` (P1). A senha não é lida pelo código da aplicação: a Data API usa o segredo.

### 3.5 Tópico SNS de alertas

- Um tópico por `stage`, sem criptografia própria. A chave `aws/sns` não aceita publicação de alarmes do CloudWatch, e o RNF-SEG-05 não lista o SNS. As mensagens de alerta não carregam dados pessoais (NFR-FND-19).
- Assinatura de e-mail opcional, pelo contexto `alertEmail` (`-c alertEmail=...`). Sem o contexto, o tópico existe sem assinante.
- Alarmes do Aurora não são criados na U1 (Q8 = B). As unidades seguintes ligam os próprios alarmes ao tópico (por exemplo, a DLQ e a latência na U4).

### 3.6 Saídas e acesso

| Saída | Uso |
|---|---|
| `DbClusterArn`, `DbSecretArn`, `DbName` | Variáveis de ambiente das Lambdas (P1), via propriedades entre stacks. `pnpm db:migrate`, via `DescribeStacks` |
| `AlertsTopicArn` | Alarmes das unidades seguintes |

O `DataStack` expõe um método `grantDataApiAccess(grantee)`, que concede ao papel da função:
- `rds-data:ExecuteStatement`, `BatchExecuteStatement`, `BeginTransaction`, `CommitTransaction` e `RollbackTransaction` no ARN do cluster.
- `secretsmanager:GetSecretValue` no ARN do segredo.

Não há chave KMS própria, então nenhuma concessão de chave é necessária.

**Limite conhecido.** A Data API usa o usuário do segredo (`engine_admin`), que tem permissão total no banco. A API de consulta (U6) é somente leitura por código, não por permissão do banco. Se for preciso impor leitura no banco, a U6 cria um segundo usuário só com leitura e um segundo segredo no seu Infrastructure Design.

### 3.7 Permissões de quem opera o `db:migrate`

Quem executa o comando precisa de permissão para:
- `cloudformation:DescribeStacks` no `DataStack` do `stage`.
- As cinco ações `rds-data:*` listadas acima, no ARN do cluster.
- `secretsmanager:GetSecretValue` no ARN do segredo.

## 4. Convenções de nomes e etiquetas

| Item | Convenção | Exemplo |
|---|---|---|
| Prefixo | `card-invoice-engine-<stage>` | `card-invoice-engine-dev` |
| Stack | `CardInvoiceEngine-<Unidade>-<stage>` | `CardInvoiceEngine-Data-dev` |
| Cluster | `<prefixo>-db` | `card-invoice-engine-dev-db` |
| Tópico | `<prefixo>-alerts` | `card-invoice-engine-dev-alerts` |
| Prefixo do SSM (unidades seguintes) | `/card-invoice-engine/<stage>/` | `/card-invoice-engine/dev/stark/public-key` |
| Etiquetas | `Project=card-invoice-engine`, `Stage=<stage>`, `Unit=<unidade>` | aplicadas por `Tags.of(app)` |

## 5. CI e implantação

- O `pr.yml` roda `cdk synth` para `dev` e `prod`, com a variável de repositório `CDK_DEFAULT_ACCOUNT` e o `cdk.context.json` versionado, sem credenciais AWS. A conta é a mesma nos dois `stage`, então um só contexto serve.
- O deploy é manual (NFR-FND-18), com `cdk deploy CardInvoiceEngine-Data-dev -c stage=dev`.
- Antes do primeiro deploy: `cdk bootstrap aws://<conta>/us-east-1`, uma vez por conta e região.
- O `README.md` descreve a ordem: bootstrap, `cdk synth` com credenciais (se faltar contexto) e commit do `cdk.context.json`, `cdk deploy` do `DataStack`, `pnpm db:migrate --stage dev`, demais stacks.

## 6. Impacto em artefatos anteriores

| Artefato | Ajuste |
|---|---|
| `nfr-requirements.md`, NFR-FND-15 | O `cdk synth` do CI depende da variável de repositório `CDK_DEFAULT_ACCOUNT` e do `cdk.context.json` versionado |
| `nfr-design/logical-components.md`, LC-05 | O `DataStack` não inclui KMS. Inclui o tópico SNS e as saídas |
| `nfr-design/nfr-design-patterns.md`, seção 5 | O item de KMS deixa de existir (Q4 = C). Concessão de acesso à Data API: ver 3.6 |
| `unit-of-work.md`, U1 | "DataStack (Aurora Serverless v2, KMS, parâmetros no SSM e segredos)" passa a "Aurora Serverless v2, segredo e tópico SNS". Os parâmetros do SSM ficam com as unidades que os usam |

## 7. Itens carregados para as outras unidades

| Item | Unidade e etapa |
|---|---|
| Criptografia do SQS com `aws/sqs` e da DLQ | U4, Infrastructure Design |
| S3 e CloudFront com OAC: `aws/s3` não funciona. Escolher SSE-S3 ou chave própria e justificar contra o RNF-SEG-05 | U7, Infrastructure Design |
| Usuário e segredo só de leitura para a API de consulta, se se quiser impor leitura no banco | U6, Infrastructure Design |
| Propagação da decisão de amostragem do X-Ray pelo HTTP API | U4, Infrastructure Design |
| Alarmes de DLQ e de `IngestToLedgerLatencyMs`, ligados ao tópico `alerts` | U4, Infrastructure Design |
| Parâmetros do SSM (chave pública da Stark, deslocamento de fechamento) | U4 e U5 |
| Revisão da capacidade do `prod` (ACU) e implantação do `prod` | Fora do escopo atual |
