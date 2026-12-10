/** Namespace das métricas do motor no CloudWatch (padrão P7). */
export const METRIC_NAMESPACE = 'CardInvoiceEngine';

export type MetricUnit = 'Milliseconds' | 'Count' | 'None';

export interface MetricInput {
  name: string;
  value: number;
  unit: MetricUnit;
  dimensions: { Stage: string };
}

export type LineWriter = (line: string) => void;

/** Chaves de primeiro nível do EMF que o nome da métrica não pode ocupar. */
const RESERVED_KEYS: ReadonlySet<string> = new Set(['_aws', 'Stage']);

const stdoutWriter: LineWriter = (line) => {
  process.stdout.write(`${line}\n`);
};

/**
 * Escreve a métrica como uma linha JSON no Embedded Metric Format (EMF).
 * O CloudWatch Logs converte a linha em métrica. Não passa pelo `Logger`, porque o contexto
 * permitido do `Logger` não aceita a chave `_aws` (padrão P7).
 */
export function emitMetric(input: MetricInput, write: LineWriter = stdoutWriter): void {
  if (input.name === '' || RESERVED_KEYS.has(input.name)) {
    throw new TypeError(`Invalid metric name "${input.name}"`);
  }
  if (!Number.isFinite(input.value)) {
    throw new TypeError(`Metric "${input.name}" must have a finite value`);
  }
  const document = {
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [
        {
          Namespace: METRIC_NAMESPACE,
          Dimensions: [['Stage']],
          Metrics: [{ Name: input.name, Unit: input.unit }],
        },
      ],
    },
    Stage: input.dimensions.Stage,
    [input.name]: input.value,
  };
  write(JSON.stringify(document));
}
