# Especificação das seeds de teste

Complementa `test-scenarios.md`. Este arquivo define quais dados existem antes de cada cenário e como os eventos são gerados. O código que cria as seeds nasce na Code Generation (ver `test-plan.md`, seção 8). Aqui fica o contrato.

## 1. Princípios

| Princípio | Regra |
|---|---|
| Determinística | Os mesmos `runId` e `anchorYear` geram sempre os mesmos IDs, valores e datas |
| Idempotente | Rodar a seed duas vezes com o mesmo `runId` não cria clientes nem cartões duplicados |
| Isolada por cenário | Cada cenário usa clientes e cartões próprios. Nenhum cenário lê dado de outro, com as exceções declaradas na seção 5 |
| Sem dado pessoal real | Nomes fictícios no formato `Cliente Teste <cenário> <runId>`. Nenhum documento de identificação |
| Proibida em produção | A CLI recusa `--stage prod` e termina com erro, em linha com RF-73 |
| Sem limpeza destrutiva | Nenhuma rotina apaga dados. O isolamento por `runId` torna a limpeza desnecessária no `dev` |

## 2. Identificadores

| Campo | Regra de geração |
|---|---|
| `runId` | Parâmetro da execução, formato `AAAAMMDDThhmm` (por exemplo `20261210T1500`) |
| `customerId` | Gerado pelo motor ao cadastrar. A seed guarda o mapa `(runId, cenário, rótulo)` para `customerId` em um arquivo local `seed-manifest.<runId>.json`, que também é anexado ao Allure |
| `cardId` | `card-<runId>-<cenário>-<rótulo>`, por exemplo `card-20261210T1500-S29-main` |
| `cardEnding` | Quatro dígitos derivados do número do cenário (`S29` vira `0029`) |
| `log.id`, `purchase.id`, `event.id` | Strings numéricas de 16 dígitos, derivadas por hash de `(runId, cenário, rótulo do evento)`. Parecem os IDs da Stark e são reproduzíveis |
| `endToEndId` | UUID determinístico (versão 5) a partir de `(runId, cenário, rótulo da compra)` |
| `holderName` | Em todo payload, o valor `TITULAR-SENTINELA-LGPD`. A varredura final procura esse texto no banco e nos logs (ver `test-plan.md`, seção 7) |

Os rótulos de evento usam a notação de `test-scenarios.md`: `L1`, `L2` para `log.id` e `P1` para `purchase.id`.

## 3. Clientes base (reservados)

Criados uma vez por ambiente, com `seed base`. **Nenhum cenário envia evento para estes clientes.** Eles servem para testar listagem e o estado "sem faturas".

| Cliente | Vencimento | Cartão | Uso |
|---|---|---|---|
| `base-05` | 5 | `card-base-05` | Lista de clientes (S43) |
| `base-10` | 10 | `card-base-10` | Lista de clientes (S43) |
| `base-15` | 15 | `card-base-15` | Cliente sem faturas (S44 #3) |
| `base-20` | 20 | `card-base-20` | Lista de clientes (S43) |
| `base-25` | 25 | `card-base-25` | Lista de clientes (S43) |

## 4. Clientes por cenário

Regra geral: **um cliente com vencimento no dia 10 e um cartão por cenário, com o rótulo `main`.** A tabela lista só o que difere da regra geral.

| Cenário | Clientes | Observação |
|---|---|---|
| S02, S03, S04, S06 | Nenhum | O corpo é rejeitado ou inválido antes de qualquer efeito no ledger. Usam o cartão do S01 só para montar um payload bem formado |
| S07 | Nenhum cliente | O `cardId` é `card-<runId>-S07-unknown`, que não é cadastrado |
| S19, S27 | Nenhum por enquanto | Bloqueados por IA-03 e IA-04. A seed cria o cliente quando o critério for liberado |
| S26 | `A` e `B`, vencimento 10 | O mesmo conjunto de eventos em ordens opostas |
| S34 | `A` e `B`, vencimento 10 | Cada um com a compra do S33 |
| S41 | `A` e `B`, vencimento 10 | Estado do S39. `A` roda o job duas vezes, `B` com duas invocações simultâneas |
| S32 | Nenhum | Funções puras. O cadastro com vencimento inválido é chamado direto no serviço e deve ser recusado |
| S42, S46, S47 | Nenhum novo | S46 reutiliza o cliente do S29. S42 e S47 não dependem de cliente |
| S43 | Todos | Lê os clientes base e os criados na execução |
| S44 | Cliente do S29 e `base-15` | |
| S45 | `volume-<runId>` (vencimento 10) e os clientes dos S36 e S37 | Ver seção 5 |

## 5. Dependências declaradas entre cenários

| Cenário leitor | Lê dados de | Motivo | Quando roda |
|---|---|---|---|
| S44, S46 | S29 | Precisam de um cliente com mais de uma fatura | Onda 2 |
| S45 #3 | S36 e S37 | Precisa de lançamentos deslocados por fatura fechada | Onda 4, depois do fechamento |
| S45 #1 e #2 | `volume-<runId>` | 600 lançamentos de 100 na mesma fatura | Onda 2 |
| S28 | Próprio | 25 estornos pendentes, cada um com `purchase.id` próprio, valores 100 a 2500 em passos de 100 | Onda 1 e leitura na onda 2 |

As ondas estão em `test-plan.md`, seção 5. A ordem existe porque o job de fechamento age em **todas** as faturas do ambiente com fechamento até a data de referência, e não só nas do cenário que o chamou.

## 6. Datas e `anchorYear`

Os cenários de `test-scenarios.md` usam as datas dos exemplos de `stories.md` (dez/2026 a mar/2027). Na camada S (ambiente), essas datas são deslocadas por `--anchor-year`.

| Camada | Datas |
|---|---|
| U, A, I (relógio injetado) | As do catálogo, sem deslocamento |
| S, E (ambiente `dev`) | Deslocadas para `anchorYear` (padrão recomendado 2035, ou seja, dez/2034 a mar/2035) |

Motivo: o EventBridge Scheduler do `dev` roda o job de fechamento todos os dias com a data real. Com datas de 2027, a partir de 04/jan/2027 o job real fecharia as faturas do cenário no meio da execução. Com 2035, isso só acontece daqui a anos. O deslocamento preserva o dia, o mês e o horário. Os cenários não dependem de ano bissexto (essa regra é coberta no S32, por teste unitário com datas fixas).

## 7. Template de payload

O gerador de eventos produz o envelope da Stark descrito no `tech-env.md`. Todo campo não listado abaixo fica fora do payload.

```json
{
  "event": {
    "id": "<event.id>",
    "created": "2026-12-20T15:00:01.000000+00:00",
    "subscription": "issuing-purchase",
    "workspaceId": "ws-test",
    "log": {
      "id": "<log.id>",
      "type": "approved",
      "created": "2026-12-20T15:00:00.000000+00:00",
      "errors": [],
      "issuingTransactionId": "<id da transação>",
      "purchase": {
        "id": "<purchase.id>",
        "endToEndId": "<uuid determinístico>",
        "cardId": "card-<runId>-S11-main",
        "cardEnding": "0011",
        "issuerAmount": 15000,
        "merchantAmount": 2990,
        "installmentCount": 1,
        "status": "approved",
        "created": "2026-12-20T15:00:00.000000+00:00",
        "holderName": "TITULAR-SENTINELA-LGPD"
      }
    }
  }
}
```

Regras do gerador:

- `purchase.created` é a data de captura. `log.created` é o instante do evento e controla a ordem do lote.
- `issuerAmount` e `merchantAmount` diferem de propósito no S11. Nos demais cenários, `merchantAmount` é igual a `issuerAmount`.
- `installmentCount` fica ausente do payload quando o cenário pede (S33 e o teste de contrato). O formato real depende de IA-01.
- O gerador tem uma função por tipo: `approved`, `reversed`, `voided`, `canceled`, `confirmed`, `denied`, `updated`. Para `reversed` e `voided`, `issuerAmount` carrega o valor do estorno (premissa de IA-03).
- A assinatura usa a chave privada de teste. O `dev` guarda a chave pública correspondente no SSM, no mesmo parâmetro que em produção guarda a chave da Stark (premissa a confirmar na U4).

## 8. Comandos propostos

Nomes provisórios. A U8 define a CLI. RF-70 e RF-71 só exigem que a seed e o simulador existam.

```bash
# uma vez por ambiente
pnpm --filter @engine/cli seed base --stage dev

# uma vez por execução do roteiro
pnpm --filter @engine/cli seed run --stage dev --run-id 20261210T1500 --anchor-year 2035

# lista o que seria criado, sem escrever nada
pnpm --filter @engine/cli seed run --stage dev --run-id 20261210T1500 --dry-run
```

Os eventos de cada cenário não vêm da seed. Os testes da camada S os enviam pelo mesmo catálogo, com `simulate`, e conferem o resultado.

## 9. Usuário analista (NP-05)

| Item | Decisão proposta |
|---|---|
| Usuário | `analista-teste@exemplo.invalid`, criado no User Pool do `dev` pelo CDK |
| Senha | No Secrets Manager do `dev`. Nunca em código, em variável de ambiente em texto puro ou no relatório |
| Login do Playwright | Pela Hosted UI, como no uso real (S42 #1 e #2) |
| JWT para os testes de API | Cliente de app do Cognito só no `dev`, com `USER_PASSWORD_AUTH`. Não existe em produção |

## 10. Verificação da seed

Depois de `seed run`, o comando confere e falha se algo estiver errado:

- Todo cliente do manifesto existe, com o vencimento esperado.
- Todo cartão do manifesto aponta para o cliente certo, e `card-<runId>-S07-unknown` não existe.
- Os clientes base não têm faturas nem lançamentos.
- O manifesto foi gravado e não tem `customerId` repetido.
