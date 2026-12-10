/**
 * Geradores reutilizáveis para testes de propriedade (PBT-07). Fora da medição de cobertura.
 * Exportados em `@engine/domain/testing` para os demais pacotes.
 */
import fc from 'fast-check';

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
