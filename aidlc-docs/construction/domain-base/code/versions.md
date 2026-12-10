# Versões das dependências: U2 `domain-base`

Consulta feita em 2026-12-10 no registro do npm (`npm view <pacote> version`), com Node.js 22.24.0 e pnpm 12.28.0. Os `package.json` gravam intervalos `^`, e o `pnpm-lock.yaml` fixa o que foi instalado.

## Dependências de `packages/domain`

| Pacote | Tipo | Mais recente no registro | Instalada | Uso |
|---|---|---|---|---|
| `date-fns` | produção | 4.4.0 | 4.4.0 | Aritmética de datas em `cycles` |
| `date-fns-tz` | produção | 3.2.0 | 3.2.0 | Data civil em America/Sao_Paulo. Aceita `date-fns` 3 ou 4 |
| `uuid` | produção | 14.0.3 | 14.0.3 | `IdGenerator` (UUID v7) |
| `pino` | produção | 10.4.0 | 10.4.0 | `Logger` |
| `zod` | produção | 4.6.7 | 4.6.7 | Esquema do cadastro |
| `pg` | desenvolvimento | 8.23.1 | 8.23.1 | Testes de integração |
| `@types/pg` | desenvolvimento | 8.23.1 | 8.23.1 | Tipos do `pg` |
| `@testcontainers/postgresql` | desenvolvimento | 12.2.2 | 12.2.2 | PostgreSQL 17 nos testes de integração |

Nenhuma versão foi baixada pela política de idade mínima do pnpm 12.

Imagem dos testes de integração: `postgres:17-alpine` (mesma linha do Aurora, 17).

## Scripts de instalação

O pnpm 12 bloqueia scripts de instalação por padrão e, na instalação do Testcontainers, gravou em `pnpm-workspace.yaml` três entradas sem valor (`cpu-features`, `protobufjs` e `ssh2`, que vêm do `dockerode`). As três ficaram como `false`: são compilações nativas opcionais (aceleração e Docker por SSH), e o Docker local funciona sem elas. O `pnpm test:integration` passou assim.

## Auditoria (`pnpm audit --audit-level high`)

Passa. Há 5 achados `moderate`, todos em dependências de desenvolvimento:

| Achado | Pacote | Caminho | Observação |
|---|---|---|---|
| GHSA-67mh-4wv8-2f99 | `esbuild` 0.18.20 | `drizzle-kit > @esbuild-kit/* > esbuild` | Já existia na U1 |
| GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | `minimatch` | `@testcontainers/postgresql > testcontainers > archiver > ... > glob > minimatch` | Novo na U2. Só roda nos testes de integração |
| GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g | `glob` 10.5.0 | O mesmo caminho do `archiver` | Novo na U2. Só roda nos testes de integração |

Nenhum deles entra nos bundles das Lambdas. Revisitar quando o `testcontainers` atualizar o `archiver`.
