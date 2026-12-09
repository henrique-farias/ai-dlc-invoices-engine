# Technical Environment: Motor de faturas de cartão de crédito (Projeto 1)

Projeto greenfield. Time de 4 pessoas, com domínio de TypeScript/JavaScript, Fastify e NestJS.
Contexto de negócio: ver `Visao_AI-DLC_Motor_de_faturas_de_cartao_de_credito_projeto_1.md`.

## Language and Package Manager

- **TypeScript 5.x** em modo `strict`, rodando em **Node.js 22 LTS** (runtime Lambda `nodejs22.x`)
- **pnpm** para todo o gerenciamento de dependências, com `pnpm-lock.yaml` versionado
- JavaScript puro é proibido em código de produção
- `any` explícito é proibido sem justificativa em comentário

## Web Framework

- **Fastify** com **Zod** (`fastify-type-provider-zod`) para validação e tipagem de requisições e respostas
- **@fastify/aws-lambda** como adaptador para Lambda
- **Frontend:** React + Vite + **TanStack Router**
- **Acesso a dados:** **Drizzle ORM** (`drizzle-orm/aws-data-api/pg`) com migrations versionadas
- **Datas:** `date-fns` + `date-fns-tz`, sempre no fuso `America/Sao_Paulo` nas regras de ciclo
- **Dinheiro:** inteiros em centavos, nunca decimais

## Cloud and Deployment

- **AWS**, conta única (workshop), região **us-east-1**, sem requisito de residência de dados
- **Serverless:** API Gateway (HTTP API) + Lambda + EventBridge Scheduler
- **Banco:** Aurora Serverless v2 (PostgreSQL), acessado pela **Data API** (sem RDS Proxy)
- **Fila:** SQS padrão com DLQ para o processamento dos webhooks
- **Frontend:** S3 + CloudFront
- **Autenticação:** Cognito (Hosted UI) com JWT authorizer no API Gateway
- **Segredos e parâmetros:** Secrets Manager e SSM Parameter Store
- **Observabilidade:** CloudWatch Logs e X-Ray
- **Criptografia e rede:** KMS, IAM, VPC conforme necessário
- **AWS CDK (TypeScript)** para toda a infraestrutura
- **CI/CD:** GitHub Actions

## Architecture and API

- **Monólito modular** em TypeScript (`ledger`, `invoices`, `cycles`), com três Lambdas que compartilham o código de domínio: API (Fastify), consumidor da SQS e job de fechamento.
- **Ingestão assíncrona:** `POST /v1/webhooks/stark` verifica a assinatura `Digital-Signature` e coloca o corpo bruto na SQS. A validação Zod é feita no **consumidor**, não no endpoint. Evento inválido vai para a DLQ.
- **Idempotência:** `log.id` do evento com constraint `UNIQUE` no ledger. O consumidor ordena por `log.created`. `endToEndId` **não** é chave única, porque se repete em autorizações incrementais.
- **API:** REST em JSON. Prefixo `/v1`, URLs em kebab-case e plural, campos em camelCase, paginação por cursor. Erros em `application/problem+json` (RFC 9457). Consultas de lançamentos devem ser paginadas (a Data API limita a resposta a 1 MB).
- **Simulação:** endpoint separado, ativo só fora de produção, que assina o payload com uma chave de teste.

### Webhook do emissor (Stark Infra, subscription `issuing-purchase`)

Referência: https://docs.starkinfra.com/get-started/card-issuing

- **Envelope:** `{ event: { id, created, subscription, workspaceId, log: { id, type, created, errors[], issuingTransactionId, purchase: {...} } } }`
- **Assinatura:** header `Digital-Signature`, verificada com a chave pública da Stark sobre o corpo bruto.
- **Retentativas da Stark:** se a resposta não for 200, reenvia até 3 vezes (após 5, 30 e 120 min).
- **Valores:** inteiros em centavos. Usar `issuerAmount` (BRL), não `merchantAmount`.
- **Campos usados de `purchase`:** `id`, `endToEndId`, `cardId`, `cardEnding`, `issuerAmount`, `installmentCount`, `status`, `created`.
- **Valores negativos** de `amount` podem ocorrer (crédito do lojista).

### Regras por `log.type`

| `log.type` | Efeito no ledger |
|---|---|
| `approved` | Cria o lançamento de débito (captura). Se `installmentCount` > 1, o motor gera uma parcela por mês. |
| `reversed` | Cria lançamento de crédito. |
| `voided` | Cria lançamento de crédito. |
| `canceled` | Só altera o status do lançamento `approved`. Sem crédito novo. |
| `confirmed` | Só atualiza o status. Sem novo lançamento. |
| `denied`, `updated` | Ignorados. |

### Regras de parcelas

- O motor divide `issuerAmount` por `installmentCount`. A diferença em centavos vai para a **primeira** parcela.
- O estorno parcial é descontado da **última parcela para a primeira**.

## Testing

- **Vitest** com cobertura mínima de **80%** de linhas (100% nas regras de ciclo e parcelas)
- **Testcontainers (PostgreSQL)** para integração. A Data API não roda localmente, então os testes usam o driver `pg` com o mesmo schema Drizzle.
- **Playwright** para E2E do frontend (login, navegar de cliente a fatura e lançamentos em até 3 cliques)
- **Testes de contrato:** payloads de exemplo da Stark validados contra o schema Zod
- **TypeScript** `tsc --noEmit` em modo strict
- **ESLint** (com regras de segurança) + **Prettier**
- **Gates do CI (a cada PR):** `tsc --noEmit`, ESLint, `prettier --check`, Vitest com cobertura, `pnpm audit`, `cdk synth`. O Playwright roda antes do deploy.
- **Desempenho:** TBD. Tempo máximo entre o webhook e o lançamento visível na fatura, a definir pelo time.

## Do NOT Use

| Prohibited | Reason | Use Instead |
| --- | --- | --- |
| JavaScript puro em produção | Perde a tipagem estrita | TypeScript `strict` |
| `any` sem justificativa | Esconde erros de tipo | `unknown` + Zod, ou tipos explícitos |
| `moment` | Obsoleto | `date-fns` + `date-fns-tz` |
| `Number` decimal para dinheiro | Erro de arredondamento | Inteiros em centavos |
| RDS Proxy | Decisão do time | Data API do Aurora |
| DynamoDB | Banco definido é relacional | Aurora PostgreSQL |
| EC2 e containers gerenciados por conta própria | Fora do modelo serverless | Lambda |
| Prisma | Binário do engine pesado em Lambda | Drizzle ORM |
| `endToEndId` como chave de idempotência | Se repete em autorizações incrementais | `log.id` |

## Security Basics

- **Webhook:** assinatura `Digital-Signature` verificada com a chave pública da Stark (em SSM Parameter Store). Assinatura inválida retorna `401` e o evento não vai para a fila.
- **Tela e API:** Cognito Hosted UI + JWT authorizer. Perfil único de analista, somente leitura.
- **Segredos:** Secrets Manager (credenciais do Aurora) e SSM Parameter Store. Nenhum segredo em código, variáveis de ambiente em texto puro ou logs.
- **Validação de entrada:** Zod em todas as fronteiras (consumidor do webhook e API).
- **Criptografia:** KMS em repouso (Aurora, SQS, S3) e TLS 1.2+ em trânsito.
- **Dados pessoais:** não registrar `holderName` nem payload completo nos logs. Guardar só `cardId` e `cardEnding`.
- **IAM:** privilégio mínimo, uma role por Lambda.
- **Compliance:** OWASP Top 10 e LGPD. PCI-DSS não se aplica (o motor não armazena PAN).
- **Dependências:** `pnpm audit` no CI.

## Open Items (TBD)

- Desempenho: tempo máximo webhook → fatura visível (a definir pelo time).
- Formato real de `installmentCount` no payload da Stark (a documentação cita o campo, mas os exemplos não o mostram). Confirmar contra um payload real ou definir no script de simulação.
- Disponibilidade de SDK oficial da Stark para Node.js na verificação de assinatura. Confirmar, ou implementar a verificação ECDSA manualmente.

## Example Code Patterns

### 1. Endpoint: `src/modules/webhooks/stark-webhook.route.ts`

Só verifica a assinatura e enfileira o corpo bruto. A validação é do consumidor.

```ts
import { SendMessageCommand, type SQSClient } from '@aws-sdk/client-sqs';
import type { FastifyPluginAsync } from 'fastify';

export interface StarkWebhookDeps {
  sqs: Pick<SQSClient, 'send'>;
  queueUrl: string;
  verifySignature: (rawBody: string, signature: string) => Promise<boolean>;
}

export const starkWebhookRoute =
  (deps: StarkWebhookDeps): FastifyPluginAsync =>
  async (app) => {
    // Mantém o corpo como string: a assinatura é calculada sobre o texto bruto.
    app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) =>
      done(null, body),
    );

    app.post('/v1/webhooks/stark', async (req, reply) => {
      const rawBody = req.body as string;
      const signature = req.headers['digital-signature'];

      const valid = typeof signature === 'string' && (await deps.verifySignature(rawBody, signature));
      if (!valid) {
        return reply
          .code(401)
          .type('application/problem+json')
          .send({ type: 'about:blank', title: 'Assinatura inválida', status: 401 });
      }

      // Sem validação de schema aqui: o consumidor valida. O evento original fica na fila/DLQ.
      await deps.sqs.send(new SendMessageCommand({ QueueUrl: deps.queueUrl, MessageBody: rawBody }));
      return reply.code(200).send({ received: true });
    });
  };
```

### 2. Schema e consumidor

`src/modules/ledger/stark-event.schema.ts`:

```ts
import { z } from 'zod';

export const starkEventSchema = z.object({
  event: z
    .object({
      id: z.string().min(1),
      subscription: z.literal('issuing-purchase'),
      log: z
        .object({
          id: z.string().min(1),
          type: z.enum(['approved', 'denied', 'confirmed', 'reversed', 'voided', 'canceled', 'updated']),
          created: z.string().datetime({ offset: true }),
          purchase: z
            .object({
              id: z.string().min(1),
              endToEndId: z.string().min(1),
              cardId: z.string().min(1),
              issuerAmount: z.number().int(),
              installmentCount: z.number().int().min(1).default(1),
            })
            .passthrough(),
        })
        .passthrough(),
    })
    .passthrough(),
});

export type StarkEvent = z.infer<typeof starkEventSchema>;
```

`src/modules/ledger/stark-event.consumer.ts`:

```ts
import type { SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { starkEventSchema, type StarkEvent } from './stark-event.schema';

export interface StarkEventConsumerDeps {
  /** Aplica o evento no ledger. Deve ser idempotente (UNIQUE em log.id). */
  applyEvent: (event: StarkEvent) => Promise<void>;
  logger: { error: (entry: Record<string, unknown>) => void };
}

/** Requer ReportBatchItemFailures habilitado no event source mapping (CDK). */
export const createStarkEventConsumer =
  (deps: StarkEventConsumerDeps) =>
  async (sqsEvent: SQSEvent): Promise<SQSBatchResponse> => {
    const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];

    for (const record of sqsEvent.Records) {
      try {
        const event = starkEventSchema.parse(JSON.parse(record.body));
        await deps.applyEvent(event);
      } catch (error) {
        // Não registra o payload: contém dados pessoais (holderName etc.).
        deps.logger.error({
          messageId: record.messageId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
        batchItemFailures.push({ itemIdentifier: record.messageId });
      }
    }

    return { batchItemFailures };
  };
```

### 3. Função de domínio: `src/modules/ledger/installments.ts`

```ts
/** Divide o total em parcelas. A diferença em centavos vai para a primeira parcela. */
export function splitInstallments(totalCents: number, count: number): number[] {
  if (!Number.isInteger(totalCents) || totalCents < 0 || !Number.isInteger(count) || count < 1) {
    throw new RangeError('totalCents deve ser inteiro >= 0 e count inteiro >= 1');
  }
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => (i === 0 ? base + remainder : base));
}

/** Distribui um estorno da última parcela para a primeira. Retorna o crédito por parcela. */
export function allocateReversal(installments: readonly number[], reversalCents: number): number[] {
  const total = installments.reduce((sum, value) => sum + value, 0);
  if (!Number.isInteger(reversalCents) || reversalCents < 0 || reversalCents > total) {
    throw new RangeError('reversalCents deve ser inteiro entre 0 e o total das parcelas');
  }
  const credits = installments.map(() => 0);
  let remaining = reversalCents;
  for (let i = installments.length - 1; i >= 0 && remaining > 0; i--) {
    const credit = Math.min(installments[i]!, remaining);
    credits[i] = credit;
    remaining -= credit;
  }
  return credits;
}
```

### 4. Testes

Convenções: injeção de dependências por parâmetro (`deps`), `Pick<>` nas interfaces do SDK, nomes de testes em português, `RangeError` para entradas inválidas.

`src/modules/webhooks/stark-webhook.route.test.ts`:

```ts
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { starkWebhookRoute } from './stark-webhook.route';

async function buildApp(signatureIsValid: boolean) {
  const sqs = { send: vi.fn().mockResolvedValue({}) };
  const app = Fastify();
  await app.register(
    starkWebhookRoute({
      sqs,
      queueUrl: 'https://sqs.us-east-1.amazonaws.com/000000000000/stark-events',
      verifySignature: async () => signatureIsValid,
    }),
  );
  return { app, sqs };
}

const post = (app: Awaited<ReturnType<typeof buildApp>>['app'], payload: string) =>
  app.inject({
    method: 'POST',
    url: '/v1/webhooks/stark',
    headers: { 'digital-signature': 'sig', 'content-type': 'application/json' },
    payload,
  });

describe('POST /v1/webhooks/stark', () => {
  it('enfileira o corpo bruto e responde 200 quando a assinatura é válida', async () => {
    const { app, sqs } = await buildApp(true);
    const body = JSON.stringify({ event: { id: '1' } });

    const res = await post(app, body);

    expect(res.statusCode).toBe(200);
    expect(sqs.send).toHaveBeenCalledTimes(1);
    expect(sqs.send.mock.calls[0]![0].input.MessageBody).toBe(body);
  });

  it('enfileira mesmo um corpo fora do schema, pois a validação é do consumidor', async () => {
    const { app, sqs } = await buildApp(true);

    const res = await post(app, '{"qualquer":"coisa"}');

    expect(res.statusCode).toBe(200);
    expect(sqs.send).toHaveBeenCalledTimes(1);
  });

  it('responde 401 e não enfileira quando a assinatura é inválida', async () => {
    const { app, sqs } = await buildApp(false);

    const res = await post(app, '{"event":{}}');

    expect(res.statusCode).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(sqs.send).not.toHaveBeenCalled();
  });
});
```

`src/modules/ledger/stark-event.consumer.test.ts`:

```ts
import type { SQSEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createStarkEventConsumer } from './stark-event.consumer';

const validEvent = {
  event: {
    id: '4673184305512448',
    subscription: 'issuing-purchase',
    log: {
      id: '5946009943277568',
      type: 'approved',
      created: '2022-09-29T19:34:50.302804+00:00',
      purchase: {
        id: '5101585013145600',
        endToEndId: '60ae1ddd-ebb0-432f-88c7-ac8014ee3c5f',
        cardId: '5975559855144960',
        issuerAmount: 10000,
        installmentCount: 3,
      },
    },
  },
};

const sqsEvent = (...bodies: string[]) =>
  ({ Records: bodies.map((body, i) => ({ messageId: `m${i}`, body })) }) as SQSEvent;

function build(applyEvent = vi.fn().mockResolvedValue(undefined)) {
  const logger = { error: vi.fn() };
  return { handler: createStarkEventConsumer({ applyEvent, logger }), applyEvent, logger };
}

describe('createStarkEventConsumer', () => {
  it('aplica o evento válido e não reporta falhas', async () => {
    const { handler, applyEvent } = build();

    const result = await handler(sqsEvent(JSON.stringify(validEvent)));

    expect(applyEvent).toHaveBeenCalledTimes(1);
    expect(result.batchItemFailures).toEqual([]);
  });

  it('reporta falha e não aplica quando o evento viola o schema', async () => {
    const { handler, applyEvent } = build();

    const result = await handler(sqsEvent('{"qualquer":"coisa"}'));

    expect(applyEvent).not.toHaveBeenCalled();
    expect(result.batchItemFailures).toEqual([{ itemIdentifier: 'm0' }]);
  });

  it('reporta falha só da mensagem que falhou ao aplicar', async () => {
    const applyEvent = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('db'));
    const { handler, logger } = build(applyEvent);

    const result = await handler(sqsEvent(JSON.stringify(validEvent), JSON.stringify(validEvent)));

    expect(result.batchItemFailures).toEqual([{ itemIdentifier: 'm1' }]);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('holderName');
  });
});
```

`src/modules/ledger/installments.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { allocateReversal, splitInstallments } from './installments';

describe('splitInstallments', () => {
  it('coloca a diferença de centavos na primeira parcela', () => {
    expect(splitInstallments(10000, 3)).toEqual([3334, 3333, 3333]);
  });

  it('mantém a soma igual ao total', () => {
    expect(splitInstallments(9999, 7).reduce((a, b) => a + b, 0)).toBe(9999);
  });

  it('rejeita valores inválidos', () => {
    expect(() => splitInstallments(100, 0)).toThrow(RangeError);
    expect(() => splitInstallments(10.5, 2)).toThrow(RangeError);
  });
});

describe('allocateReversal', () => {
  it('desconta da última parcela para a primeira', () => {
    expect(allocateReversal([3334, 3333, 3333], 4000)).toEqual([0, 667, 3333]);
  });

  it('rejeita estorno maior que o total', () => {
    expect(() => allocateReversal([100, 100], 201)).toThrow(RangeError);
  });
});
```
