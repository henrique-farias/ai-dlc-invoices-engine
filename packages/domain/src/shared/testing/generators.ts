/**
 * Geradores reutilizáveis para testes de propriedade (PBT-07). Fora da medição de cobertura.
 * Exportados em `@engine/domain/testing` para os demais pacotes.
 */
import fc from 'fast-check';
import { LOG_ALLOWED_KEYS } from '../logging/allowed-keys';

/** Stages válidos do CDK e do `db:migrate`. */
export const stageArb = (): fc.Arbitrary<'dev' | 'prod'> => fc.constantFrom('dev', 'prod');

/** Texto que nunca está vazio nem é só espaço. */
export const nonBlankStringArb = (maxLength = 40): fc.Arbitrary<string> =>
  fc.string({ minLength: 1, maxLength }).filter((s) => s.trim() !== '');

/** Texto vazio ou só com espaços, tratado como ausente nas variáveis de ambiente. */
export const blankStringArb = (): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(' ', '\t', '\n'), { maxLength: 4 }).map((chars) => chars.join(''));

const accountIdArb = (): fc.Arbitrary<string> =>
  fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 12, maxLength: 12 }).map((d) => d.join(''));

const resourceIdArb = (): fc.Arbitrary<string> => fc.stringMatching(/^[a-z][a-z0-9-]{0,30}$/);

/** ARN de cluster do Aurora. */
export const clusterArnArb = (): fc.Arbitrary<string> =>
  fc
    .tuple(accountIdArb(), resourceIdArb())
    .map(([account, id]) => `arn:aws:rds:us-east-1:${account}:cluster:${id}`);

/** ARN de segredo do Secrets Manager. */
export const secretArnArb = (): fc.Arbitrary<string> =>
  fc
    .tuple(accountIdArb(), resourceIdArb())
    .map(([account, id]) => `arn:aws:secretsmanager:us-east-1:${account}:secret:${id}-AbCdEf`);

/** Nome de banco do PostgreSQL. */
export const databaseNameArb = (): fc.Arbitrary<string> =>
  fc.stringMatching(/^[a-z_][a-z0-9_]{0,30}$/);

/** Nome de variável de ambiente no formato `UPPER_SNAKE`. */
export const envVarNameArb = (): fc.Arbitrary<string> =>
  fc.stringMatching(/^[A-Z][A-Z0-9_]{0,20}$/);

/** Nome de métrica do CloudWatch sem as chaves reservadas do EMF. */
export const metricNameArb = (): fc.Arbitrary<string> =>
  fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,30}$/).filter((n) => n !== 'Stage');

/** Unidade de métrica aceita por `emitMetric`. */
export const metricUnitArb = (): fc.Arbitrary<'Milliseconds' | 'Count' | 'None'> =>
  fc.constantFrom('Milliseconds', 'Count', 'None');

/** Valor numérico finito de métrica. */
export const metricValueArb = (): fc.Arbitrary<number> =>
  fc.oneof(fc.integer(), fc.double({ noNaN: true, noDefaultInfinity: true }));

// ---------------------------------------------------------------------------------------------
// U2 `domain-base`
// ---------------------------------------------------------------------------------------------

/** Tipo de lista de um cursor. */
export const cursorKindArb = (): fc.Arbitrary<string> => fc.stringMatching(/^[a-z][a-z-]{0,19}$/);

/** Número finito que sobrevive ao JSON sem mudar (sem `-0`). */
const jsonNumberArb = (): fc.Arbitrary<number> =>
  fc.oneof(
    fc.integer(),
    fc.double({ noNaN: true, noDefaultInfinity: true }).filter((n) => !Object.is(n, -0)),
  );

/** Posição de cursor com 1 ou 2 chaves, pequena o bastante para caber em 512 caracteres. */
export const cursorPositionArb = (): fc.Arbitrary<Record<string, string | number>> =>
  fc.dictionary(
    fc.stringMatching(/^[a-zA-Z][a-zA-Z0-9]{0,9}$/),
    fc.oneof(fc.string({ maxLength: 20 }), jsonNumberArb()),
    { minKeys: 1, maxKeys: 2 },
  );

const pad = (value: number, size = 2): string => String(value).padStart(size, '0');

/** `Date` em UTC entre os anos dados, inclusive. */
export const utcInstantArb = (minYear = 2020, maxYear = 2035): fc.Arbitrary<Date> =>
  fc.date({
    min: new Date(Date.UTC(minYear, 0, 1)),
    max: new Date(Date.UTC(maxYear, 11, 31, 23, 59, 59, 999)),
    noInvalidDate: true,
  });

/** `IsoDate` (`YYYY-MM-DD`) entre os anos dados, inclusive. */
export const isoDateArb = (minYear = 2020, maxYear = 2035): fc.Arbitrary<string> =>
  utcInstantArb(minYear, maxYear).map(
    (d) => `${String(d.getUTCFullYear())}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
  );

/** Dia de vencimento permitido (RF-31). */
export const dueDayArb = (): fc.Arbitrary<5 | 10 | 15 | 20 | 25> =>
  fc.constantFrom(5, 10, 15, 20, 25);

/** Deslocamento de fechamento permitido (CY-01). */
export const closingOffsetArb = (): fc.Arbitrary<number> => fc.integer({ min: 1, max: 20 });

/** Instante em texto no formato de `purchase.created` (CY-05), com o valor esperado em UTC. */
export interface InstantText {
  text: string;
  /** Instante esperado, já cortado no milissegundo. */
  expectedMs: number;
  /** Fuso escrito no texto: ausente, `Z` ou deslocamento em minutos. */
  zone: 'none' | 'Z' | number;
}

/**
 * Nomes de cliente de um conjunto pequeno, com variações de maiúsculas e espaços, para provocar
 * colisões de `nameKey` nos testes do cadastro.
 */
export const customerNameArb = (): fc.Arbitrary<string> =>
  fc.constantFrom(
    'Ana Souza',
    'ana  souza',
    ' ANA SOUZA ',
    'Bruno Lima',
    'bruno lima',
    'Carla Dias',
  );

/** `cardId` de um conjunto pequeno, para provocar cartões disputados. */
export const cardIdArb = (): fc.Arbitrary<string> =>
  fc.constantFrom('card-1', 'card-2', 'card-3', 'card-4', 'card-5', 'card-6');

/** Entrada válida de cadastro. */
export const registerInputArb = (): fc.Arbitrary<{
  name: string;
  dueDay: number;
  cardIds: string[];
}> =>
  fc.record({
    name: customerNameArb(),
    dueDay: dueDayArb(),
    cardIds: fc.uniqueArray(cardIdArb(), { minLength: 1, maxLength: 3 }),
  });

/** Texto que os testes de dados pessoais procuram no log e nas mensagens de erro. */
export const PII_SENTINEL = 'TITULAR-SENTINELA-LGPD';

/** Chave da lista de permissão do `Logger`. */
export const allowedLogKeyArb = (): fc.Arbitrary<string> => fc.constantFrom(...LOG_ALLOWED_KEYS);

/** Chave fora da lista de permissão, incluindo as sensíveis. */
export const forbiddenLogKeyArb = (): fc.Arbitrary<string> =>
  fc.oneof(
    fc.constantFrom('holderName', 'name', 'cardId', 'cardEnding', 'payload', 'body', 'rawBody'),
    fc
      .stringMatching(/^[a-zA-Z][a-zA-Z0-9]{0,12}$/)
      .filter((key) => !(LOG_ALLOWED_KEYS as readonly string[]).includes(key)),
  );

/** Valor primitivo gravável sem perda: texto de até 256 caracteres, número finito, booleano, nulo. */
export const logPrimitiveArb = (): fc.Arbitrary<string | number | boolean | null> =>
  fc.oneof(
    fc.string({ maxLength: 256 }).filter((s) => !s.includes(PII_SENTINEL)),
    jsonNumberArb(),
    fc.boolean(),
    fc.constant(null),
  );

/** Árvore de log: chaves permitidas e proibidas, até 4 níveis. A sentinela só fica sob proibidas. */
export type LogTree = { [key: string]: LogTree | string | number | boolean | null };

export const logTreeArb = (): fc.Arbitrary<LogTree> => {
  const { tree } = fc.letrec<{ tree: LogTree }>((tie) => ({
    tree: fc
      .array(
        fc.oneof(
          // Na profundidade máxima, o fast-check usa só o primeiro gerador (folha).
          { maxDepth: 4 },
          fc.tuple(forbiddenLogKeyArb(), fc.constant(PII_SENTINEL)),
          fc.tuple(allowedLogKeyArb(), logPrimitiveArb()),
          fc.tuple(allowedLogKeyArb(), tie('tree')),
        ),
        { maxLength: 4 },
      )
      .map((pairs) => {
        const node: LogTree = {};
        for (const [key, value] of pairs) {
          Object.defineProperty(node, key, { value, enumerable: true, writable: true });
        }
        return node;
      }),
  }));
  return tree;
};

export const instantTextArb = (): fc.Arbitrary<InstantText> =>
  fc
    .record({
      instant: utcInstantArb(),
      zone: fc.oneof(
        fc.constant<'none'>('none'),
        fc.constant<'Z'>('Z'),
        fc.integer({ min: -12 * 60, max: 14 * 60 }).map((m) => m - (m % 15)),
      ),
      fraction: fc.array(fc.integer({ min: 0, max: 9 }), { maxLength: 6 }),
      withSeconds: fc.boolean(),
    })
    .map(({ instant, zone, fraction, withSeconds }) => {
      const seconds = withSeconds || fraction.length > 0;
      const offsetMinutes = typeof zone === 'number' ? zone : 0;
      // O texto mostra a hora local do deslocamento escolhido.
      const local = new Date(instant.getTime() + offsetMinutes * 60_000);
      const date = `${String(local.getUTCFullYear())}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`;
      const time = `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
      const secondsText = seconds ? `:${pad(local.getUTCSeconds())}` : '';
      const fractionText = fraction.length > 0 ? `.${fraction.join('')}` : '';
      let zoneText = '';
      if (zone === 'Z') zoneText = 'Z';
      else if (typeof zone === 'number') {
        const sign = zone < 0 ? '-' : '+';
        const abs = Math.abs(zone);
        zoneText = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
      }
      const millis = fraction.length > 0 ? Number(fraction.join('').padEnd(3, '0').slice(0, 3)) : 0;
      const base = Date.UTC(
        local.getUTCFullYear(),
        local.getUTCMonth(),
        local.getUTCDate(),
        local.getUTCHours(),
        local.getUTCMinutes(),
        seconds ? local.getUTCSeconds() : 0,
        millis,
      );
      return {
        text: `${date}T${time}${secondsText}${fractionText}${zoneText}`,
        expectedMs: base - offsetMinutes * 60_000,
        zone,
      };
    });
