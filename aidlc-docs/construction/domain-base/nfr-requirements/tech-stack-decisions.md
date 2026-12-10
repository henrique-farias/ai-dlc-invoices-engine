# Decisões de stack tecnológica: U2 `domain-base`

Fontes: `construction/plans/domain-base-nfr-requirements-plan.md` (Q1 a Q6, todas A) e `construction/foundation/nfr-requirements/tech-stack-decisions.md`. A stack da U1 continua valendo. Este arquivo registra só o que a U2 acrescenta ou confirma.

Política de versões: a mesma da U1. O `pnpm-lock.yaml` fixa as versões instaladas, e a política de idade mínima do pnpm 12 pode levar a uma versão um pouco anterior à mais recente (ver `foundation/code/versions.md`).

## 1. Decisões desta etapa

| # | Área | Escolha | Alternativa descartada | Motivo | Origem |
|---|---|---|---|---|---|
| 1 | Log | `pino` por baixo do `Logger` do `shared`. O `Logger` aplica a lista de permissão (SH-07) e entrega a entrada ao `pino`. O `redact` do `pino` fica como segunda barreira. Destino síncrono na saída padrão. O Fastify da U4 recebe a mesma instância | `Logger` próprio sem `pino` | Mantém a decisão 5 da U1 e uma só biblioteca de log no monorepo. A lista de permissão do Functional Design entra como camada acima | Q1 = A |
| 2 | UUID v7 | Pacote `uuid`, função `v7` | Implementação própria com `crypto.getRandomValues` | Segue o RFC 9562 e mantém a ordem dentro do processo, sem código próprio para manter. A ordem é conferida pela propriedade P-18 | Q2 = A |
| 3 | Parâmetro `closingOffsetDays` | SSM `/card-invoice-engine/<stage>/closing-offset-days`, resolvido pelo CDK na implantação e entregue como `CLOSING_OFFSET_DAYS` | Leitura do SSM em tempo de execução. Constante no `StageConfig` | Todas as Lambdas mudam juntas, sem chamada ao SSM na inicialização. A troca não muda código | Q3 = A |
| 4 | Fuso horário | `date-fns` 4 com `date-fns-tz` 3 (`formatInTimeZone`, `toZonedTime`) | `@date-fns/tz` | Segue o `tech-env.md`. O `date-fns-tz` 3.2.0 aceita `date-fns` 3 ou 4 | Q4 = A |
| 5 | Cobertura | Limites por pasta no Vitest: 100% de linhas e de ramos em `src/cycles/**`. 80% de linhas no restante | 100% também nas partes puras de `shared` | Cumpre o gate do plano de execução sem subir o custo no restante | Q5 = A |
| 6 | Validação do cadastro | Esquema Zod em `customers`, com o erro convertido em `RangeError` | Validação escrita à mão | Um só esquema para o serviço e para a leitura do arquivo da seed (U8). O Zod já é dependência do domínio pela U3 | Q6 = A |

## 2. Dependências que a U2 instala

Todas em `packages/domain`, como dependências de produção, porque entram nos bundles das Lambdas.

| Pacote | Mais recente no registro (2026-12-10) | Intervalo previsto | Uso |
|---|---|---|---|
| `date-fns` | 4.4.0 | `^4.4.0` | Aritmética de datas em `cycles` (`addDays`, `subDays`, `addMonths`) |
| `date-fns-tz` | 3.2.0 | `^3.2.0` | Data civil em `America/Sao_Paulo` (`toCaptureDate`, `Clock.today`) |
| `uuid` | 14.0.3 | `^14.0.3` | `IdGenerator` (UUID v7) |
| `pino` | 10.4.0 | `^10.4.0` | Implementação do `Logger` |
| `zod` | 4.6.7 | `^4.6.7` | Esquema de `RegisterCustomerInput`. A U3 usa no `starkEventSchema` |

Já estavam previstas na seção 3 do `tech-stack-decisions.md` da U1 (`pino`, `zod`, `date-fns`, `date-fns-tz`). O `uuid` é novo. As versões instaladas vão para o `versions.md` da Code Generation da U2.

Pontos a conferir na Code Generation:

| Ponto | Como conferir |
|---|---|
| `uuid` 14 é só ESM e traz os próprios tipos | Importação em ESM e `pnpm typecheck` |
| `pino` empacotado pelo esbuild sem `pino-pretty` nem `thread-stream` | Usar o destino síncrono, sem `transport`. O teste de carga do bundle da U1 (`bundle-load.test.ts`) ganha uma importação do `Logger` |
| `date-fns-tz` com `date-fns` 4 | Tabelas de exemplo de `business-logic-model.md`, seção 1.2 |

## 3. Impacto em outras unidades

| Unidade | Impacto |
|---|---|
| U4 `ingestion` | O Fastify recebe a instância do `pino` criada pelo `Logger` do `shared` (decisão 1). O consumidor recebe `CLOSING_OFFSET_DAYS` |
| U5 `closing` e U6 `query-api` | Recebem `CLOSING_OFFSET_DAYS` (NFR-DMB-12) |
| U8 `simulation-seed` | Usa o esquema Zod do cadastro para ler o arquivo da seed (decisão 6) |
| Infrastructure Design da U2 | Decide quem cria o parâmetro do SSM e com qual valor inicial (7) |

## 4. Verificação da PBT-09

Nenhum framework novo. O `fast-check` com `@fast-check/vitest` da U1 atende as propriedades P-01 a P-18. Os geradores de datas, instantes, `DueDay`, posições de cursor, entradas de log e cadastros são construídos com os arbitraries do `fast-check` em `shared/testing/generators.ts`.
