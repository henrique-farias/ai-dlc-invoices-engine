# Arquitetura de implantação: U2 `domain-base`

A U2 não tem stack. Este arquivo mostra onde o código e os dados da U2 entram na implantação das outras unidades.

## 1. Onde a U2 roda

```mermaid
flowchart LR
    SSM["SSM closing-offset-days"]
    Ingestion["IngestionStack U4"]
    Closing["ClosingStack U5"]
    QueryApi["QueryApiStack U6"]
    Lambdas["Lambdas com o codigo da U2"]
    Aurora["Aurora da U1 com customers e cards"]
    Ingestion -->|cria| SSM
    SSM -->|valor na implantacao| Ingestion
    SSM -->|valor na implantacao| Closing
    SSM -->|valor na implantacao| QueryApi
    Ingestion --> Lambdas
    Closing --> Lambdas
    QueryApi --> Lambdas
    Lambdas -->|Data API| Aurora
```

Texto alternativo:

- O `IngestionStack` (U4) cria o parâmetro `closing-offset-days` no SSM.
- Na implantação, o CloudFormation lê o valor e o entrega como `CLOSING_OFFSET_DAYS` às Lambdas do `IngestionStack`, do `ClosingStack` (U5) e do `QueryApiStack` (U6).
- Essas Lambdas levam no bundle o código da U2 (`shared`, `customers`, `cycles`) e acessam as tabelas `customers` e `cards` no Aurora da U1 pela Data API.
- A CLI da U8 (`seed`) também usa o `CustomerService` da U2, de fora da AWS, pela Data API.

## 2. Ordem de implantação com a U2

| Passo | Ação | Depende de |
|---|---|---|
| 1 | `cdk deploy CardInvoiceEngine-Data-<stage>` | Credenciais da conta e `cdk.context.json` (pendências da U1) |
| 2 | `pnpm db:migrate --stage <stage>` (aplica a migration da U2) | Passo 1 |
| 3 | `cdk deploy CardInvoiceEngine-Ingestion-<stage>` (cria o parâmetro) | Passo 2 e Code Generation da U4 |
| 4 | `QueryApi`, `Closing`, `Web` e `Simulator`, na ordem de `shared-infrastructure.md` | Passo 3 |
| 5 | `seed` (U8) | Passo 2 |

Antes da U4 existir, a U2 é verificada só localmente: testes unitários e de propriedade (`pnpm test`) e testes de integração com Testcontainers (`pnpm test:integration`).

## 3. Remoção

A remoção segue o sentido inverso de `shared-infrastructure.md`. Remover o `IngestionStack` apaga o parâmetro. Anote o valor antes, se ele não for o inicial (7), e restaure com o procedimento da seção 3.3 de `infrastructure-design.md`.
