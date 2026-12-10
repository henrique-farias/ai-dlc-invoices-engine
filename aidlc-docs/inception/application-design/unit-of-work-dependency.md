# Dependências entre unidades de trabalho

Base: `unit-of-work.md`, `component-dependency.md` e as respostas Q4 = A, Q5 = B e Follow-up 2 = A do `unit-of-work-plan.md`.

## 1. Tipos de dependência

| Sigla | Significado |
|---|---|
| `C` | De código: a unidade importa código da outra |
| `E` | De esquema: usa tabelas criadas pela outra |
| `I` | De infraestrutura: o stack CDK usa recursos do stack da outra |
| `K` | De contrato: usa um contrato definido na outra (HTTP ou evento), sem importar código |
| `-` | Nenhuma |

Toda unidade depende também da `foundation` (monorepo, Drizzle, CI e base do CDK). Essa dependência não aparece na matriz, para não poluir.

## 2. Matriz de dependências

Leitura: a linha depende da coluna.

| Unidade ↓ depende de → | U2 `domain-base` | U3 `ledger-core` | U4 `ingestion` | U5 `closing` | U6 `query-api` | U7 `web` |
|---|---|---|---|---|---|---|
| U1 `foundation` | - | - | - | - | - | - |
| U2 `domain-base` | | - | - | - | - | - |
| U3 `ledger-core` | C, E | | - | - | - | - |
| U4 `ingestion` | C | C, E | | - | - | - |
| U5 `closing` | C | C, E | - | | - | - |
| U6 `query-api` | C, E | C, E | I (HTTP API e Lambda da API) | - | | - |
| U7 `web` | - | - | - | - | K (contrato `/v1`), I (Cognito, URL da API) | |
| U8 `simulation-seed` | C, E (seed) | C (tipos do evento) | K (webhook), I (URL do webhook) | - | - | - |

Notas:
- U3 usa de U2 as funções do `CycleCalculator`, `CustomerService` e os tipos de `shared`.
- U5 usa de U3 o `InvoiceRepository` e o `InvoiceTotalsPort`. O `InvoiceClosingService` fica no módulo `invoices`, que a U3 criou.
- U6 e U4 editam o mesmo app (`apps/api`). A U4 cria `buildApp` e o registro de rotas. A U6 adiciona arquivos de rota e uma linha de registro.
- U7 não importa código da U6. Depende do contrato HTTP definido no Functional Design da U6 e dos identificadores do Cognito e da URL da API (saídas do stack ou parâmetros do SSM).
- U8 não depende de código de aplicação em tempo de build, exceto `CustomerService` (seed) e os tipos do evento. Em tempo de execução, `simulate` envia ao webhook da U4.

## 3. Diagrama

```mermaid
flowchart TD
    U1["U1 foundation"]
    U2["U2 domain-base"]
    U3["U3 ledger-core"]
    U4["U4 ingestion"]
    U5["U5 closing"]
    U6["U6 query-api"]
    U7["U7 web"]
    U8["U8 simulation-seed"]

    U1 --> U2
    U2 --> U3
    U3 --> U4
    U3 --> U5
    U3 --> U6
    U4 -->|HTTP API e Lambda da API| U6
    U6 -.->|contrato HTTP e Cognito| U7
    U4 -.->|webhook| U8
    U3 -.->|tipos do evento| U8
    U2 -.->|seed| U8
```

Linhas contínuas: dependência de código, esquema ou infraestrutura. Linhas pontilhadas: dependência de contrato ou de uso só em tempo de execução. A `foundation` alimenta todas as unidades, e as setas não foram repetidas.

### Alternativa em texto

```
U1 foundation        -> base de todas as unidades
U2 domain-base       <- U1
U3 ledger-core       <- U2 (e U1)
U4 ingestion         <- U3
U5 closing           <- U3
U6 query-api         <- U3, U2 e, para o HTTP API, U4
U7 web               <- contrato e Cognito da U6 (sem código)
U8 simulation-seed   <- U2 (seed), U3 (tipos), U4 (webhook, em tempo de execução)

Onda 1: U1
Onda 2: U2
Onda 3: U3
Onda 4 (paralelo): U4, U5, U6, U7
Onda 5: U8
```

## 4. Ordem e caminho crítico

| Onda | Unidades | Pode começar quando |
|---|---|---|
| 1 | U1 | Imediatamente |
| 2 | U2 | U1 concluída |
| 3 | U3 | U2 concluída |
| 4 | U4, U5, U6, U7 | U3 concluída, com as condições abaixo |
| 5 | U8 | U4 concluída |

Condições dentro da onda 4 (Q5 = B):

| Unidade | Condição |
|---|---|
| U4 | Nenhuma além da U3. Cria `buildApp` e o HTTP API primeiro, porque a U6 usa ambos |
| U5 | Nenhuma além da U3 |
| U6 | Pode fazer Functional Design, NFR e o código dos `QueryService` e das rotas em paralelo com a U4. O stack `QueryApiStack` e a execução do `apps/api` esperam o `buildApp` e o HTTP API da U4 |
| U7 | Começa depois do Functional Design da U6, que fixa o contrato `/v1`. O stack `WebStack` espera as saídas do Cognito da U6 |

Caminho crítico: U1, U2, U3, U4, U6, U7. A U3 é o gargalo e a de maior risco (regras de ciclo, parcelas e estornos). A U5 e a U8 ficam fora do caminho crítico.

## 5. Pontos de contato entre unidades

| Ponto | Dono | Quem usa | Como evitar conflito |
|---|---|---|---|
| `packages/domain/src/shared/index.ts` | U2 (U1 cria `shared/db`) | U3 a U8 | Exportações adicionadas só pela U2 |
| Pasta de migrations | U1 (estrutura) | U2 e U3 (e U5, se precisar) | Uma migration por unidade e por tabela, em ordem de data |
| `apps/api/src/app.ts` e registro de rotas | U4 | U6 | Cada unidade cria arquivos próprios e adiciona só uma linha de registro |
| `packages/domain/src/invoices/` | U3 | U5 | A U5 adiciona arquivos novos (`closing/`) e um método em `InvoiceRepository`, sem alterar a alocação |
| `infra/` (stacks) | U1 (`DataStack`) | U4 a U8 | Um stack por unidade, valores trocados por propriedades e parâmetros do SSM |
| Contrato `/v1` | U6 | U7 | A U6 publica o esquema das respostas no Functional Design |
| Esquema do evento Stark (`starkEventSchema`) | U3 | U4 (consumidor), U8 | Tipos exportados de `ledger`, sem lógica |

## 6. Acoplamento entre unidades e portas do domínio

As regras de `component-dependency.md` continuam valendo:
- Nenhum módulo importa outro para chamá-lo. A ligação é por porta, no composition root de cada app.
- O `InvoiceTotalsPort` (declarado em `invoices`, implementado em `ledger`) vive dentro da U3, e a ligação ocorre nos composition roots da U4 (consumidor), da U5 (fechamento) e da U6 (API).
- A U3 define `ports.ts` dos dois módulos. As unidades seguintes só os ligam.

## 7. Verificações

| Verificação | Resultado |
|---|---|
| Sem ciclo entre unidades | Sim. A única dependência que parece circular, entre U4 e U6, tem sentido único (U6 usa o HTTP API da U4) |
| Cada onda só depende de ondas anteriores | Sim |
| A ordem respeita Q4 = A, Q5 = B e Follow-up 2 = A | Sim |
| Dependências de infraestrutura reconhecidas | Sim. Seção 2 (tipo `I`) e Seção 5 |
