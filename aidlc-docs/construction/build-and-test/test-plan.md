# Plano e roteiro de teste

Regra do plano: criar cenários que cobrem todos os critérios de aceite das histórias, gerar as seeds, executar no ambiente e fechar com um relatório Allure dos cenários testados e da cobertura.

| Documento | Conteúdo |
|---|---|
| `test-scenarios.md` | 47 cenários e a matriz dos 97 critérios de aceite (critério, cenário, camada, unidade, situação) |
| `seed-spec.md` | Dados e eventos de cada cenário, identificadores e comandos de seed |
| Este arquivo | Estratégia, roteiro de execução, configuração do Allure, critérios de saída, riscos e decisões |

## 1. Situação em 2026-12-10

| Item | Situação |
|---|---|
| Código | Não existe. A U1 `foundation` está no Code Generation, Parte 1, aguardando aprovação do plano |
| Ferramentas nesta máquina | Sem Node.js, pnpm, git, AWS CLI, Docker nem Java no PATH |
| Ambiente `dev` na AWS | Não implantado. Depende da U1 até a U8 |
| O que existe | Os cenários, a matriz de cobertura, a especificação das seeds e este plano |

Consequência: **nada deste plano foi executado.** As seeds e a execução no ambiente acontecem no Build and Test, depois da U8, em uma máquina com as ferramentas e credenciais da AWS. Os documentos estão escritos para que essa execução seja mecânica.

## 2. Estratégia

| Camada | Cenários | Ferramenta | Roda em |
|---|---|---|---|
| U. Unitário e propriedade | Regras puras (ciclo, fechamento, parcelas, estorno) | Vitest, fast-check | Local e CI |
| A. API e consumidor | Webhook, consumidor, rotas de consulta com dependências injetadas | Vitest, `app.inject` | Local e CI |
| I. Integração | Ledger, pendentes, faturas, fechamento, consultas com banco real | Vitest, Testcontainers (PostgreSQL) | Local e CI, exige Docker |
| E. E2E | Login, navegação, telas | Playwright | `dev` |
| S. Ambiente | Fluxo completo: webhook assinado, SQS, consumidor, Aurora, API | Vitest, simulador, API real | `dev` |

Regras:

1. **Um critério, pelo menos um teste.** Cada teste leva o ID do critério no nome e no rótulo do Allure.
2. **Os mesmos cenários em várias camadas.** O catálogo de eventos e de resultados esperados é um só. As camadas U, A e I rodam com o relógio injetado e as datas do catálogo. A camada S roda com datas deslocadas por `anchorYear` (`seed-spec.md`, seção 6).
3. **Critério bloqueado vira teste ignorado com motivo**, nunca teste que passa por chute. Cinco critérios estão bloqueados por IA-03, IA-04 e IA-05, e um está parcial por IA-06.
4. **Propriedades complementam os exemplos.** Cada propriedade de `test-scenarios.md`, seção 5, vive em `*.property.test.ts` com o mesmo rótulo de critério.
5. **Sem mock onde o critério depende do ambiente.** A DLQ, o JWT do API Gateway, a latência de 60 s e o `holderName` nos logs só são provados na camada S.

## 3. Pré-requisitos do ambiente de execução

| Item | Requisito |
|---|---|
| Máquina | Node.js 22, pnpm, Docker (Testcontainers), AWS CLI com credenciais da conta do workshop |
| AWS | Região `us-east-1`. `cdk bootstrap` feito. `cdk.context.json` versionado |
| Implantação | Todas as stacks do `dev` implantadas (U1 a U8), com `pnpm db:migrate --stage dev` aplicado |
| Segredos | Chave de teste do simulador (par de chaves) e chave pública no SSM. Senha do analista de teste no Secrets Manager |
| Permissões do executor | Invocar a Lambda do job de fechamento, ler a SQS e a DLQ (`GetQueueAttributes`, `ReceiveMessage`), ler o CloudWatch Logs Insights, e `rds-data:ExecuteStatement` somente leitura |
| Rede | Acesso à URL do API Gateway e do CloudFront do `dev` |
| Allure | Pacote npm `allure` (versão 3), instalado como dependência de desenvolvimento. Não exige Java |

## 4. Quando cada coisa roda

| Momento | O que roda | Resultado |
|---|---|---|
| A cada PR (CI) | Camadas U, A e I, com cobertura de linhas (80%, e 100% em ciclo e parcelas). Gera `allure-results` | O relatório Allure do PR é anexado como artefato |
| Build and Test, no `dev` | Roteiro da seção 5, ondas 0 a 5 | Relatório Allure final do ambiente |

## 5. Roteiro de execução no ambiente

O job de fechamento age em **todas** as faturas do ambiente com fechamento até a data de referência. Por isso os cenários que o invocam (S36, S37, S39, S40 e S41) rodam em fila, depois dos demais. Os cenários dentro de uma onda paralela não dependem uns dos outros.

| Onda | Passo | Cenários | Execução |
|---|---|---|---|
| 0 | Preparação | n/a | Implantar o `dev`, aplicar migrations, rodar `seed base` e `seed run`, validar o manifesto |
| 1 | Ingestão, ledger, fora de ordem, ciclos, parcelas e estornos | S01 a S31, S33 a S35, S38 (sem S19 e S27, que estão bloqueados) | Paralela |
| 2 | Consulta e telas | S28 (leitura), S42, S43, S44, S45 (#1 e #2), S46, S47 | Paralela. Playwright para os critérios de tela |
| 3 | Fechamento | S36, S37, S39, S40, S41 | **Sequencial**, um por vez |
| 4 | Leitura depois do fechamento | S45 (#3) | Playwright |
| 5 | Verificações globais e relatório | Varredura de privacidade, DLQ, cobertura dos critérios, Allure | Ver seções 6 e 7 |

Comandos propostos (nomes finais definidos no Code Generation):

```bash
# Onda 0
pnpm cdk deploy --all -c stage=dev
pnpm db:migrate --stage dev
pnpm --filter @engine/cli seed base --stage dev
pnpm --filter @engine/cli seed run --stage dev --run-id $RUN_ID --anchor-year 2035

# Ondas 1 a 4
pnpm --filter @engine/acceptance test:env --stage dev --run-id $RUN_ID --wave 1
pnpm --filter @engine/acceptance test:env --stage dev --run-id $RUN_ID --wave 2
pnpm --filter @engine/acceptance test:env --stage dev --run-id $RUN_ID --wave 3 --sequence
pnpm --filter @engine/acceptance test:e2e --stage dev --run-id $RUN_ID

# Onda 5
pnpm ac:coverage
pnpm allure generate
```

### Espera por consistência eventual

O fluxo S é assíncrono (SQS). Os testes não usam `sleep` fixo. Cada verificação consulta a cada 1 segundo até o limite de 60 segundos (RNF-DES-01) e falha com a última resposta anexada. O S12 mede e anexa o tempo real.

### Se um cenário falhar

A execução continua nos demais cenários da onda. As ondas seguintes só rodam se as anteriores não tiverem falha de ambiente (stack fora do ar, credencial inválida). Falha de critério não interrompe o roteiro, para o relatório mostrar o quadro completo.

## 6. Allure

### 6.1 Ferramentas

| Camada | Pacote | Fonte |
|---|---|---|
| Vitest | `allure-vitest` (reporter e setup), `allure-js-commons` | Documentação do Allure para Vitest |
| Playwright | `allure-playwright` | Documentação do Allure para Playwright |
| Relatório | `allure` (CLI da versão 3, instalada como pacote local) | Documentação do Allure 3 |

O `vitest` e o `@vitest/runner` precisam ter a mesma versão e constar nas `devDependencies`, senão o `allure-vitest` falha com "no vitest context is detected".

Configuração do Vitest (acrescentada ao `vitest.shared.ts` da U1):

```ts
setupFiles: ['allure-vitest/setup'],
reporters: ['verbose', ['allure-vitest/reporter', { resultsDir: 'allure-results' }]],
```

Configuração do Playwright:

```ts
reporter: [['line'], ['allure-playwright', { resultsDir: 'allure-results' }]],
use: { trace: 'retain-on-failure' },
```

Cada pacote grava no próprio `allure-results`. O `allure generate` lê todas as pastas com esse nome, porque `resultsDir` fica sem valor no `allurerc`. O `environmentInfo` do reporter guarda só o da última execução, então o ambiente (stage, região, `runId`, `anchorYear`, versões, commit) é gravado em `environment.properties` pelo script de relatório, uma vez.

### 6.2 Rótulos

Todo teste de critério é declarado por um helper que aplica os rótulos antes de executar o corpo:

```ts
// packages/domain/src/shared/testing/criterio.ts (proposto)
import * as allure from 'allure-js-commons';
import { it } from 'vitest';

export type Camada = 'U' | 'A' | 'I' | 'E' | 'S';

export function criterio(
  id: `US-${number}.${number}`,
  n: number,
  titulo: string,
  meta: { cenario: string; camada: Camada; unidade: string },
  corpo: () => Promise<void> | void,
) {
  it(`${id} #${n}: ${titulo}`, async () => {
    const { epico, historia } = indiceDeCriterios(id); // gerado a partir de stories.md
    await allure.epic(epico);
    await allure.feature(`${id} ${historia}`);
    await allure.story(`Critério #${n}`);
    await allure.label('ac', `${id}#${n}`);
    await allure.label('cenario', meta.cenario);
    await allure.label('camada', meta.camada);
    await allure.parentSuite(meta.camada);
    await allure.suite(meta.unidade);
    await corpo();
  });
}
```

O `indiceDeCriterios` vem de um JSON gerado por `pnpm ac:index`, que lê `stories.md`. Assim os nomes de épico e história no relatório são os do documento.

Critério bloqueado usa `criterioBloqueado(id, n, titulo, meta, 'IA-03')`. O helper aplica os mesmos rótulos, adiciona o rótulo `bloqueio` com o ID do item em aberto e chama `ctx.skip()` dentro do corpo. O resultado aparece no Allure como ignorado, com o motivo. A primeira execução deve confirmar que o `allure-vitest` registra o ignorado com a mensagem. Se não registrar, o fallback é gravar o resultado pelo `allure.logStep` com status `skipped`.

### 6.3 Hierarquia que o relatório mostra

| Visão do Allure | Conteúdo |
|---|---|
| Comportamentos (Behaviors) | Épico (E1 a E6), depois história (`US-4.3 Parcelar a compra`), depois critério (`Critério #2`) |
| Suites | Camada (Unitário, API, Integração, E2E, Ambiente), depois unidade (U2 a U7) |
| Rótulos | `ac`, `cenario`, `camada`, `bloqueio` |
| Passos | Dado, Quando e Então de cada critério, por `allure.step`. Cada passo anexa o que enviou e o que recebeu |

### 6.4 Evidências anexadas

| Evidência | Quando |
|---|---|
| Payload enviado (corpo e `log.id`) | Todo teste da camada S. Só dados fictícios, com a sentinela de LGPD |
| Resposta da API e cabeçalhos relevantes | Camadas A e S |
| Estado lido do ledger e da fatura (JSON) | Depois do Então |
| Tempo medido do S12 | Camada S |
| Screenshot e trace do Playwright | Falha, e screenshot final nos cenários S42 a S47 |
| `seed-manifest.<runId>.json` | Anexo global |
| `ac-coverage.md` e `ac-coverage.csv` | Anexo global (seção 6.5) |
| `coverage-summary.md` (linhas por pacote) | Anexo global |

### 6.5 Cobertura

O Allure mostra o que rodou. Ele não sabe quais critérios existem, então um critério sem teste não aparece. Por isso a cobertura dos critérios vem de um script próprio, `pnpm ac:coverage`, que roda antes do `allure generate`.

O script:

1. Lê `stories.md` e extrai os 97 critérios. O parser foi validado contra o arquivo atual e encontra 97.
2. Lê a matriz de `test-scenarios.md` (cenário, camadas esperadas e situação).
3. Lê todos os `*-result.json` de `allure-results` e reúne os rótulos `ac`, `camada` e o status.
4. Classifica cada critério:

| Classe | Regra |
|---|---|
| Coberto | Pelo menos um resultado `passed` em cada camada esperada e nenhum `failed` ou `broken` |
| Coberto parcialmente | Aprovado, mas alguma camada esperada da matriz não rodou. A coluna "camadas faltantes" lista quais |
| Falhou | Algum resultado `failed` ou `broken` |
| Bloqueado | Só resultados ignorados com o rótulo `bloqueio` |
| Sem teste | Nenhum resultado com o rótulo do critério |

5. Grava `reports/ac-coverage.json`, `reports/ac-coverage.csv` e `reports/ac-coverage.md`, com totais por épico, por história e por camada.
6. Sai com código diferente de zero se existir critério **Sem teste** ou **Falhou**. Bloqueado e Coberto parcialmente não reprovam, mas aparecem em destaque.

Os arquivos do passo 5 entram no relatório pelo `globalAttachments` do `allurerc`. O CSV também sai pelo plugin `csv` do Allure.

A cobertura de linhas do Vitest (v8) é uma segunda medida. O script `coverage:summary` converte o `coverage-summary.json` em um `coverage-summary.md` por pacote, comparado com os mínimos (80% geral, 100% em ciclo e parcelas), e esse arquivo também entra como anexo global.

### 6.6 Configuração do relatório

```js
// allurerc.mjs (proposto)
import { defineConfig } from 'allure';

export default defineConfig({
  name: `Motor de faturas - ${process.env.STAGE ?? 'local'} - ${process.env.RUN_ID ?? 'sem-run'}`,
  output: './allure-report',
  historyPath: './allure-history.jsonl',
  globalAttachments: ['./reports/ac-coverage.*', './reports/coverage-summary.md', './reports/seed-manifest.*.json'],
  qualityGate: { rules: [{ maxFailures: 0 }] },
  plugins: {
    awesome: { options: { reportName: 'Motor de faturas', reportLanguage: 'pt' } },
    csv: { options: { fileName: 'allure-report.csv' } },
  },
});
```

Pontos a confirmar na primeira execução, porque a documentação consultada não os detalha: o código do idioma português em `reportLanguage`, as demais regras do Quality Gate (como taxa de sucesso mínima), e o formato exato de `globalAttachments` com curingas.

O `historyPath` dá tendência e detecção de testes instáveis entre execuções. No CI, o arquivo é guardado como artefato.

### 6.7 O que o relatório final entrega

| Pergunta | Onde o relatório responde |
|---|---|
| Quais cenários rodaram e o resultado de cada um | Visão de Comportamentos, por épico, história e critério |
| Quantos critérios estão cobertos | Anexo `ac-coverage.md` e página inicial |
| Que critérios não têm teste, estão bloqueados ou falharam | Mesmo anexo, com o item em aberto que bloqueia |
| Qual camada cobriu cada critério | Coluna de camadas do anexo e a visão de Suites |
| Qual evidência sustenta o resultado | Passos e anexos de cada teste |
| Cobertura de linhas | Anexo `coverage-summary.md` |
| Em que ambiente e com quais dados | Ambiente na página inicial e `seed-manifest` |

## 7. Verificações globais (onda 5)

| Verificação | Como | Falha se |
|---|---|---|
| Privacidade (RNF-SEG-07) | Procura `TITULAR-SENTINELA-LGPD` nas tabelas do Aurora (consulta somente leitura por tabela e coluna de texto) e no CloudWatch Logs Insights das Lambdas, no intervalo da execução | Qualquer ocorrência |
| DLQ | Conta mensagens na DLQ e compara com as esperadas: S04 e S06 (corpo fora do schema), S07, S08, S18 e as duas variações inválidas do S33 (`installmentCount` 0 e -1) | Houver mensagem a mais ou a menos |
| Idempotência global | Para cada `log.id` do manifesto, confirma uma única linha em `processed_events` | Qualquer duplicidade |
| Seed de produção | Confirma que a stack do simulador não existe no ambiente `prod` (RF-73), quando houver `prod` | A stack existe |
| Cobertura dos critérios | `pnpm ac:coverage` | Há critério sem teste ou com falha |

## 8. Mudanças necessárias nos planos existentes

Nada abaixo foi alterado. Cada item precisa de aprovação.

| Plano | Mudança | Motivo |
|---|---|---|
| U1, Passo 2 (`package.json`, `vitest.shared.ts`) | Adicionar as dependências de desenvolvimento `allure`, `allure-vitest`, `allure-playwright` e `allure-js-commons`, o setup e o reporter do Allure no `vitest.shared.ts`, e o `allurerc.mjs` na raiz | O reporter precisa existir desde o primeiro teste |
| U1, Passo 2 (`.gitignore`) | Acrescentar `allure-results/`, `allure-report/`, `reports/` e `seed-manifest.*.json` | Artefatos gerados |
| U1, premissa 4 (`versions.md`) | Incluir os pacotes do Allure na consulta de versões, conferindo a compatibilidade de `vitest` e `@vitest/runner` | Evita o erro de versão |
| U1, Passo 3 (esqueleto) | Criar o pacote `@engine/acceptance` (camada S, Playwright, `ac:coverage`, `ac:index`, `coverage:summary`) | Os testes de ambiente não pertencem a nenhum app |
| U3, Code Generation | Entregar o catálogo de cenários (geradores de evento e resultados esperados) e o helper `criterio` junto com as primeiras regras de negócio | A U3 precisa dos geradores antes da U8. A U8 reaproveita o catálogo |
| U8, Code Generation | `seed base`, `seed run`, `simulate` e o `--anchor-year`, conforme `seed-spec.md` | RF-70 e RF-71 |
| NFR Requirements e `tech-stack-decisions.md` | Registrar Allure e `@engine/acceptance` | Decisão de ferramenta |

## 9. Critérios de saída

O Build and Test termina bem quando:

1. `pnpm ac:coverage` sai com código zero: nenhum critério **Sem teste** ou **Falhou**.
2. Os 91 critérios prontos estão **Cobertos** em todas as camadas esperadas.
3. Os 6 critérios bloqueados ou parciais aparecem no relatório com o item em aberto que os bloqueia, ou foram liberados e testados.
4. O Allure gera o relatório sem erro e o Quality Gate passa (`maxFailures: 0`).
5. As verificações globais da seção 7 passam.
6. Os mínimos de cobertura de linhas (80%, e 100% em ciclo e parcelas) são atendidos.
7. O mesmo roteiro rodado duas vezes com `runId` diferentes dá o mesmo resultado.

## 10. Riscos

| ID | Risco | Mitigação |
|---|---|---|
| R1 | O job de fechamento age em todo o ambiente, e cenários interferem uns nos outros | Ondas da seção 5 e clientes próprios por cenário. S36, S37, S39, S40 e S41 rodam em fila |
| R2 | O agendamento real do `dev` fecha faturas do cenário no meio da execução | `anchorYear` de 2035 (`seed-spec.md`, seção 6) |
| R3 | A regra "fatura aberta atual" pode depender do relógio real (NP-02), e isso quebra o S36 e o S37 no ambiente | Decidir no Functional Design da U3. Enquanto isso, os dois cenários valem nas camadas U e I com relógio injetado |
| R4 | Os testes do ambiente precisam de um JWT sem a Hosted UI (NP-05) | Cliente de app só no `dev` (`seed-spec.md`, seção 9) |
| R5 | O `401` do API Gateway não segue `application/problem+json` (NP-03) | O S47 exclui esse caso, ou a US-6.6 #1 é ajustada |
| R6 | O `dev` usa Aurora de 0,5 a 2 ACU (Infrastructure Design, Q2 = A). A onda 1 em paralelo, com muitos clientes e o S45 com 600 lançamentos, pode causar lentidão ou limitação na Data API | Limitar a concorrência da onda 1 (por exemplo 8 execuções simultâneas), manter o limite de 60 s nas esperas e anexar o tempo de cada espera. Se houver estouro, subir o ACU máximo do `dev` ou reduzir a concorrência |
| R7 | O `allure-vitest` não registra o teste ignorado com motivo como esperado | Fallback descrito na seção 6.2, verificado na primeira execução |
| R8 | A documentação do Allure 3 muda entre versões | Versão fixada pelo `pnpm-lock.yaml`. Os pontos da seção 6.6 são conferidos na primeira execução |
| R9 | Docker indisponível no CI para o Testcontainers | O runner do GitHub Actions tem Docker. Localmente, a camada I é pulada com aviso explícito, e o `ac:coverage` marca as camadas faltantes |

## 11. Decisões pendentes

| ID | Decisão | Recomendação |
|---|---|---|
| D1 | Aprovar as mudanças da seção 8 nos planos da U1, U3 e U8 | Aprovar. O custo de adotar o Allure depois é reescrever o rótulo de cada teste |
| D2 | `anchorYear` do ambiente | 2035 |
| D3 | Os testes da camada S leem o estado só pela API de consulta, ou também pela Data API somente leitura | Os dois. A API para o que ela expõe, a Data API para `processed_events` e `pending_events` |
| D4 | Os 6 critérios bloqueados ou parciais esperam o Functional Design da U3, ou a decisão sai antes | Decidir IA-03, IA-04 e IA-05 antes do Code Generation da U3, para os testes nascerem completos |
| D5 | O Allure roda também a cada PR, ou só no Build and Test | A cada PR, com as camadas U, A e I |
