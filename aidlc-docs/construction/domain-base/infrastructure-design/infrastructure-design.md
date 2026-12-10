# Infrastructure Design: U2 `domain-base`

Base: `construction/plans/domain-base-infrastructure-design-plan.md` (Q1 = C e as 4 decisões adotadas), `nfr-design/` (P11 a P13, LC-21, LC-22, LC-29) e `construction/shared-infrastructure.md`.

A U2 não cria stack, Lambda, fila nem rota. Ela define as tabelas, o contrato do parâmetro `closing-offset-days` e um módulo de nomes no `infra`, que a U4, a U5 e a U6 usam.

## 1. Resumo das decisões

| Tema | Decisão | Origem |
|---|---|---|
| Criação do parâmetro `closing-offset-days` | Pelo `IngestionStack` da U4, o primeiro stack que precisa dele. A U5 e a U6 recebem o parâmetro por propriedade | Q1 = C |
| Definição do parâmetro | Nome, tipo, valor inicial e padrão permitido ficam em `infra/lib/parameters.ts`, criado na Code Generation da U2 | Decisão 4 do plano, NFR-DMB-12 |
| Leitura | `valueForStringParameter`, resolvido pelo CloudFormation na implantação, entregue em `CLOSING_OFFSET_DAYS` | Decisão 2 do plano, P11 |
| Permissão no SSM | Nenhuma Lambda recebe `ssm:GetParameter` para este parâmetro | Decisão 3 do plano |
| Tabelas | `customers` e `cards` no cluster da U1, por migration | LC-21, LC-22 |
| Testes de integração | PostgreSQL 17 local no Testcontainers. Sem recurso AWS | P13 |

## 2. Mapeamento dos componentes lógicos

| Componente | Infraestrutura | Quem provisiona |
|---|---|---|
| LC-21 e LC-22 (esquema e migration) | Aurora PostgreSQL Serverless v2 da U1, banco `invoices` | U1 (`DataStack`). A U2 só acrescenta a migration |
| LC-26 (`loadCycleConfig`) | Variável `CLOSING_OFFSET_DAYS` das Lambdas | U4, U5, U6 |
| Parâmetro `closing-offset-days` | SSM Parameter Store, `String`, nível padrão | U4 (`IngestionStack`) |
| LC-29 (integração) | Docker local, imagem `postgres:17` | Nenhum recurso AWS |
| LC-09, LC-16 a LC-20, LC-23 a LC-25 | Código no bundle das Lambdas | n/a |

## 3. Parâmetro `closing-offset-days`

### 3.1 Contrato (`infra/lib/parameters.ts`, U2)

| Item | Valor |
|---|---|
| Nome | `/card-invoice-engine/<stage>/closing-offset-days` |
| Tipo | `String` (o SSM não tem tipo numérico) |
| Valor inicial | `7` (RF-31) |
| `AllowedPattern` | `^([1-9]\|1[0-9]\|20)$` (de 1 a 20, CY-01). O SSM recusa um `put-parameter` fora do padrão |
| Descrição | Dias entre o fechamento e o vencimento da fatura (RF-31) |
| Etiquetas | `Project`, `Stage` e `Unit` (a do stack que cria, `ingestion`) |

O módulo exporta `closingOffsetParameterName(stage)`, `CLOSING_OFFSET_DEFAULT` e `CLOSING_OFFSET_ALLOWED_PATTERN`. Um teste confere que o padrão aceita exatamente os inteiros de 1 a 20 e que o valor inicial cumpre o padrão e a regra CY-01, para os dois `stage`.

### 3.2 Criação e leitura

| Stack | O que faz |
|---|---|
| `IngestionStack` (U4) | Cria o `ssm.StringParameter` com o contrato acima. Expõe o parâmetro como propriedade pública. Lê o valor por `valueForStringParameter` para a Lambda do consumidor e a da API |
| `ClosingStack` (U5) | Recebe o parâmetro do `IngestionStack` por propriedade e lê o valor da mesma forma para a Lambda de fechamento |
| `QueryApiStack` (U6) | Igual à U5, para as Lambdas da API de consulta. A U6 já depende da U4 pelo HTTP API |

Receber o parâmetro por propriedade cria a dependência entre os stacks no CDK, que implanta o `IngestionStack` primeiro.

### 3.3 Troca do valor (US-4.2 #5)

1. `aws ssm put-parameter --name /card-invoice-engine/<stage>/closing-offset-days --value <n> --overwrite`. O SSM recusa valores fora de 1 a 20.
2. Reimplantar os três stacks com `--force`: `cdk deploy CardInvoiceEngine-Ingestion-<stage> CardInvoiceEngine-Closing-<stage> CardInvoiceEngine-QueryApi-<stage> --force`.

O `--force` é necessário. Sem mudança no template, o CDK não executa a implantação, e o CloudFormation não lê o parâmetro de novo. Os três stacks são reimplantados no mesmo comando para as Lambdas trocarem de valor juntas (NFR-DMB-12). A regra de transição CY-08 trata as faturas que já existem.

A troca manual pelo SSM fica como desvio do template. O CloudFormation só reescreve o valor se a propriedade `value` do template mudar. Por isso o valor inicial nunca muda no código depois da primeira implantação. O `README.md` documenta o procedimento (Code Generation da U4).

### 3.4 Riscos

| Risco | Tratamento |
|---|---|
| Remover o `IngestionStack` apaga o parâmetro, e a reimplantação volta ao valor 7 | O procedimento de remoção em `shared-infrastructure.md` (seção 5) avisa. No `dev`, o valor é anotado antes da remoção |
| Valor trocado no SSM e uma implantação sem `--force` | As Lambdas continuam com o valor anterior. A seção 3.3 é o único procedimento documentado |
| A U5 passa a depender do `IngestionStack` | Já era a ordem de implantação (`shared-infrastructure.md`, seção 5). A dependência entra no grafo da seção 4 desse arquivo |

## 4. Tabelas e migration

| Item | Decisão |
|---|---|
| Local | Cluster e banco `invoices` da U1, esquema `public` |
| Migration | Primeira migration do repositório, gerada pelo `drizzle-kit generate` a partir de LC-21. Contém `customers`, `cards`, as restrições de NFR-DMB-04 e o índice em `cards.customer_id` |
| Aplicação no `dev` | `pnpm db:migrate --stage dev`, depois do `DataStack` implantado e das credenciais configuradas. Fica para o Build and Test, porque a conta ainda não tem credenciais (pendência da U1) |
| Aplicação nos testes de integração | O migrador do Drizzle para `node-postgres` aplica a mesma pasta `drizzle/` no PostgreSQL do Testcontainers (P13) |
| Volume e custo | Dezenas de clientes (seed). Sem efeito na capacidade mínima do Aurora |

## 5. Categorias sem recurso novo

| Categoria | Motivo |
|---|---|
| Computação | Nenhuma Lambda na U2 |
| Mensageria | Sem fila nem evento |
| Rede | Sem rota nem VPC nova |
| Monitoramento | A `ConfigError` na inicialização aparece na métrica `Errors` da Lambda. Os alarmes ficam com a U4, a U5 e a U6 |

## 6. Ajustes em documentos anteriores

| Documento | Antes | Agora |
|---|---|---|
| `foundation/infrastructure-design/infrastructure-design.md`, item "Parâmetros do SSM" | Deslocamento de fechamento com a U4 e a U5 | Contrato na U2 (`infra/lib/parameters.ts`), criação na U4, leitura na U4, U5 e U6 |
| `shared-infrastructure.md` | Sem o parâmetro e sem a dependência `Closing <- Ingestion` | Atualizado nesta etapa |
| `nfr-design/logical-components.md` da U2 | Sem componente no `infra` | Acrescentado o LC-30 (`infra/lib/parameters.ts`), ver seção 3.1 |
