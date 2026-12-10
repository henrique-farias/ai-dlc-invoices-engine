# Infraestrutura compartilhada

Recursos e convenções criados pela U1 `foundation` e usados pelas demais unidades. Este documento é atualizado por cada unidade que acrescentar um recurso compartilhado.

Detalhes e decisões: `construction/foundation/infrastructure-design/infrastructure-design.md`.

## 1. Recursos compartilhados

| Recurso | Dono | Usado por | Como as unidades o usam |
|---|---|---|---|
| Aurora PostgreSQL Serverless v2 (cluster, banco `invoices`) | U1 (`DataStack`) | U3, U4, U5, U6, U8 (CLI) | Variáveis de ambiente `DB_CLUSTER_ARN`, `DB_SECRET_ARN` e `DB_NAME`, pelas propriedades do stack, e `DataStack.grantDataApiAccess(função)` |
| Segredo das credenciais do Aurora | U1 (`DataStack`) | As mesmas | A Data API usa o segredo. O código não lê a senha |
| Tópico SNS `alerts` | U1 (`DataStack`) | U4 (alarmes de DLQ e de latência), U5, U6 | `AlertsTopicArn`. Cada unidade cria os seus alarmes e os liga ao tópico |
| VPC padrão da conta | A conta | `DataStack` (cluster) | Só o Aurora usa. As Lambdas ficam fora da VPC |
| `EngineFunction` (construct de Lambda) | U1 (`infra/lib/constructs`) | U4, U5, U6, U8 | Toda Lambda usa o construct (ESM, `arm64`, rastreamento ativo, logs de 7 dias) |
| `lambdaBundling` e `lambdaEntries` | U1 (`infra/lib`) | U4, U5, U6, U8 | Cada unidade registra a sua entrada para o teste de carga do bundle |
| `StageConfig` (`dev` ou `prod`) | U1 (`infra/lib/stage.ts`) | Todas as unidades com stack | Lê o `stage` do contexto e fornece os nomes |
| Fábricas de cliente AWS com X-Ray | U1 (`shared/aws`) | Todas as unidades que chamam serviços AWS | Nenhuma unidade cria cliente do SDK diretamente |
| Migrations (`packages/domain/drizzle/`) | U1 (estrutura) | U2, U3 (e U5, se precisar) | Cada unidade acrescenta as migrations das suas tabelas |
| Tabelas `customers` e `cards` | U2 (migration) | U3, U6, U8 | Lidas e gravadas só pelo código do módulo `customers` |
| Parâmetro SSM `/card-invoice-engine/<stage>/closing-offset-days` | Contrato: U2 (`infra/lib/parameters.ts`). Recurso: U4 (`IngestionStack`) | U4, U5, U6 | O `IngestionStack` expõe o parâmetro por propriedade. Cada stack lê com `valueForStringParameter` e entrega `CLOSING_OFFSET_DAYS` às suas Lambdas. Trocar o valor: `put-parameter` e reimplantar os três stacks com `--force` (`domain-base/infrastructure-design/infrastructure-design.md`, seção 3.3) |

## 2. Chaves de criptografia

Não há chave KMS própria (Q4 = C). Os serviços usam as chaves gerenciadas pela AWS.

| Serviço | Chave | Observação |
|---|---|---|
| Aurora | `aws/rds` | U1 |
| Secrets Manager | `aws/secretsmanager` | U1 |
| SQS | `aws/sqs` | U4 |
| S3 | A definir | A `aws/s3` não funciona com CloudFront e OAC. A U7 decide entre SSE-S3 e uma chave própria, e justifica contra o RNF-SEG-05 |
| SNS `alerts` | Sem criptografia própria | A chave `aws/sns` não aceita publicação de alarmes do CloudWatch |
| CloudWatch Logs | Criptografia padrão do serviço | RNF-SEG-05 não lista logs |

## 3. Convenções

| Item | Convenção |
|---|---|
| Região | `us-east-1` |
| Conta | `CDK_DEFAULT_ACCOUNT` (variável de ambiente local, variável de repositório no CI) |
| Prefixo de recursos | `card-invoice-engine-<stage>` |
| Nome de stack | `CardInvoiceEngine-<Unidade>-<stage>`, com `<Unidade>` em `Data`, `Ingestion`, `Closing`, `QueryApi`, `Web` e `Simulator` |
| SSM | `/card-invoice-engine/<stage>/<chave>` |
| Etiquetas | `Project`, `Stage` e `Unit` |
| `stage` | `dev` (implantado) e `prod` (desenhado, não implantado). `Simulator` não existe com `stage=prod` (RF-73) |
| IAM | Uma role por Lambda. Cada função recebe só o que usa |

## 4. Dependências entre stacks

```
Data (U1)  <-  Ingestion (U4)  <-  QueryApi (U6)  <-  Web (U7)
Data (U1)  <-  Closing (U5)
Ingestion (U4)  <-  Closing (U5)      (parâmetro closing-offset-days)
Data (U1)  <-  QueryApi (U6)
Ingestion (U4)  <-  Simulator (U8)
```

Os stacks do mesmo app CDK recebem os recursos por propriedades. Um stack só usa o que o stack anterior expõe. Nenhuma unidade altera o `DataStack`.

## 5. Ordem de implantação e remoção

Implantação: Data, Ingestion, QueryApi, Closing, Web, Simulator. Cada stack seguinte depois do seu predecessor. Depois do `DataStack` e a cada unidade que cria tabelas, roda o `pnpm db:migrate --stage <stage>`.

Remoção: no sentido inverso. O `DataStack` é o último, e a remoção apaga o banco sem snapshot final no `dev`. Remover o `IngestionStack` apaga o parâmetro `closing-offset-days`, e a reimplantação volta ao valor 7. Anote o valor antes, se ele tiver sido trocado.
