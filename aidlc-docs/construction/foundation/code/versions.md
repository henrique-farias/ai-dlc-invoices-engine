# Versões das dependências: U1 `foundation`

Consulta feita em 2026-12-10 no registro do npm (`npm view <pacote> version`), com Node.js 22.24.0. Os `package.json` gravam intervalos a partir destas versões, e o `pnpm-lock.yaml` fixa o que foi instalado.

## Ferramentas

| Item | Versão | Observação |
|---|---|---|
| Node.js | 22.24.0 (`.nvmrc` = 22, `engines` = `>=22.12.0 <23`) | O Vitest 5 exige Node 22.12 ou superior |
| pnpm | 12.28.0 (`packageManager`) | Ativado pelo corepack |

## Política de idade mínima do pnpm 12

O pnpm 12 recusa versões publicadas há pouco tempo (`minimumReleaseAge`), como proteção da cadeia de suprimentos. Na primeira instalação, ele acrescentou sozinho uma lista de exceções ao `pnpm-workspace.yaml` para as versões mais novas do AWS SDK e do `@types/node`. A lista foi removida e os intervalos foram baixados (`^3.1150.0` e `^22.19.0`), para que o pnpm escolha a versão mais nova que já cumpre a política. Resultado: `@aws-sdk/*` 3.1187.0 e `@types/node` 22.20.7.

O pnpm 12 também bloqueia scripts de instalação por padrão. O `esbuild` foi liberado com `pnpm approve-builds esbuild`, que grava `allowBuilds` no `pnpm-workspace.yaml`.

## Dependências

| Pacote | Mais recente no registro | Instalada | Motivo da diferença |
|---|---|---|---|
| `typescript` | 7.0.2 | 5.9.3 | `tech-env.md` fixa TypeScript 5.x. O `typescript-eslint` 8.75 aceita `>=4.8.4 <6.1.0`. Intervalo `~5.9.3` |
| `@types/node` | 26.6.12 | 22.20.7 | Tipos da linha do runtime (Node 22). Idade mínima do pnpm |
| `turbo` | 2.11.14 | 2.11.14 | |
| `vitest` | 5.1.2 | 5.1.2 | |
| `@vitest/coverage-v8` | 5.1.2 | 5.1.2 | Mesma versão do `vitest` (dependência de par exata) |
| `fast-check` | 4.11.0 | 4.11.0 | |
| `@fast-check/vitest` | 0.6.2 | 0.6.2 | Aceita `vitest` `^4.1.0 \|\| ^5.0.0` e `fast-check` `^4.10.3 \|\| ^5.0.0` |
| `eslint` | 10.16.0 | 10.16.0 | |
| `@eslint/js` | 10.0.1 | 10.0.1 | |
| `typescript-eslint` | 8.75.0 | 8.75.0 | Aceita `eslint` `^10.0.0` |
| `eslint-plugin-security` | 4.2.1 | 4.2.1 | |
| `globals` | 17.15.0 | 17.15.0 | Globais do Node no ESLint |
| `prettier` | 3.10.2 | 3.10.2 | |
| `aws-cdk-lib` | 2.278.0 | 2.278.0 | Node `>= 20.0.0`. Maior constante da linha 17 do Aurora: `VER_17_9` |
| `constructs` | 10.8.1 | 10.8.1 | |
| `aws-cdk` (CLI) | 2.1149.0 | 2.1149.0 | |
| `esbuild` | 0.28.2 | 0.28.2 | |
| `drizzle-orm` | 0.45.4 | 0.45.4 | Exporta `drizzle-orm/aws-data-api/pg` e o migrador da Data API |
| `drizzle-kit` | 0.31.11 | 0.31.11 | Traz `esbuild` 0.18 por `@esbuild-kit/*` (ver auditoria) |
| `@aws-sdk/client-rds-data` | 3.1188.0 | 3.1187.0 | Idade mínima do pnpm |
| `@aws-sdk/client-cloudformation` | 3.1188.0 | 3.1187.0 | Idade mínima do pnpm. Premissa 8 do plano |
| `aws-xray-sdk-core` | 3.12.0 | 3.12.0 | |
| `tsx` | 4.23.15 | 4.23.15 | Premissa 8 do plano |

## Auditoria (`pnpm audit --audit-level high`)

Passa. Há 1 achado `moderate`: GHSA-67mh-4wv8-2f99 no `esbuild` 0.18.20, que só afeta o servidor de desenvolvimento do esbuild. O caminho é `drizzle-kit > @esbuild-kit/esm-loader > @esbuild-kit/core-utils > esbuild`, dependência de desenvolvimento que não entra nos bundles. O `drizzle-kit` 0.31.11 é a versão mais nova. Revisitar quando o `drizzle-kit` remover o `@esbuild-kit`.

## Compatibilidade conferida contra `tech-stack-decisions.md`, seção 4

`@fast-check/vitest` 0.6 com `vitest` 5 e `fast-check` 4 exige Node.js 22.12 ou superior. O ambiente usa 22.24.0, e o `engines` da raiz exige `>=22.12.0`.
