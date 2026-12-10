# Arquitetura de implantação: U1 `foundation`

Base: `infrastructure-design.md`. Este documento mostra o que a U1 implanta, como as demais unidades se ligam a ela e a ordem de implantação.

## 1. O que a U1 implanta

Só o `DataStack` do `stage` `dev`. O `prod` fica desenhado e não é implantado.

```mermaid
flowchart TD
    Dev["Pessoa que opera"]
    Gh["GitHub Actions pr.yml"]
    Cf["CloudFormation"]

    subgraph Aws["Conta AWS us-east-1"]
        subgraph Data["DataStack dev"]
            Cluster["Aurora PostgreSQL 17 Serverless v2 com Data API"]
            Secret["Secrets Manager credenciais"]
            Topic["SNS alerts"]
        end
        Vpc["VPC padrao"]
        Later["Lambdas das unidades U4 a U8"]
    end

    Dev -->|cdk deploy| Cf
    Cf --> Data
    Dev -->|pnpm db migrate| Cluster
    Gh -->|cdk synth sem credenciais| Cf
    Cluster --- Vpc
    Cluster --- Secret
    Later -->|Data API HTTPS e IAM| Cluster
    Later -->|alarmes| Topic
```

### Alternativa em texto

```
Pessoa que opera -> cdk deploy -> CloudFormation -> DataStack dev
DataStack dev: Aurora PostgreSQL 17 Serverless v2 (Data API), segredo no Secrets Manager, tópico SNS alerts
Aurora usa sub-redes da VPC padrão, sem acesso público e sem regra de entrada
Pessoa que opera -> pnpm db:migrate -> Aurora (Data API)
GitHub Actions (pr.yml) -> cdk synth sem credenciais (usa cdk.context.json e CDK_DEFAULT_ACCOUNT)
Lambdas das unidades U4 a U8 -> Aurora pela Data API (HTTPS e IAM, fora da VPC); alarmes -> tópico alerts
```

## 2. Pontos de acesso

| Quem | Como acessa | Autorização |
|---|---|---|
| Lambdas (U3 a U8) | Data API do RDS, HTTPS | IAM (`grantDataApiAccess`) e o segredo do banco |
| Quem opera migrations | `pnpm db:migrate`, Data API | IAM do usuário ou perfil (seção 3.7 de `infrastructure-design.md`) |
| Quem investiga dados | `aws rds-data execute-statement` | IAM, mesmas permissões |
| CI | Nenhum acesso à AWS | Sem credenciais |

Não existe conexão TCP do aplicativo com o banco. O Aurora fica sem acesso público e sem regra de entrada.

## 3. Ordem de implantação (todas as unidades)

| Passo | Ação | Quem |
|---|---|---|
| 0 | `cdk bootstrap aws://<conta>/us-east-1` (uma vez) | Pessoa com credenciais |
| 1 | `cdk synth -c stage=dev` com credenciais, se faltar a busca da VPC no `cdk.context.json`. Commit do arquivo | Pessoa com credenciais |
| 2 | `cdk deploy CardInvoiceEngine-Data-dev -c stage=dev` | Pessoa com credenciais |
| 3 | `pnpm db:migrate --stage dev` | Pessoa com credenciais |
| 4 | Stacks das demais unidades (`Ingestion`, `Closing`, `QueryApi`, `Web`, `Simulator`) em `cdk deploy`, nesta ordem de dependência: Data, Ingestion, QueryApi, Closing, Web, Simulator | Pessoa com credenciais |
| 5 | Nova unidade com tabelas novas: `pnpm db:migrate --stage dev` depois do `cdk deploy` dela | Pessoa com credenciais |

A ordem do passo 4 segue `unit-of-work-dependency.md`: a `QueryApi` usa o HTTP API da `Ingestion`, e a `Web` usa o Cognito da `QueryApi`.

## 4. Remoção do ambiente

| Ação | Efeito |
|---|---|
| `cdk destroy CardInvoiceEngine-Data-dev` | Apaga cluster, segredo e tópico. O cluster é apagado sem snapshot final e os dados se perdem (Q3 = B). A VPC padrão não é afetada |
| Antes de apagar | Se os dados importam, tirar um snapshot manual do cluster |

## 5. Verificações

| Verificação | Resultado |
|---|---|
| Todo componente com recurso AWS tem mapeamento | Sim (seção 2 de `infrastructure-design.md`) |
| O CI não precisa de credenciais AWS | Sim, com `cdk.context.json` versionado e `CDK_DEFAULT_ACCOUNT` |
| Aurora sem acesso público | Sim (`publiclyAccessible: false` explícito e sem regra de entrada) |
| A ordem de implantação respeita a matriz de dependências das unidades | Sim |
