import type { DbConfig } from '../src/shared/db';

/** Stages aceitos pelo comando, iguais aos do CDK (`infra/lib/stage.ts`). */
export const MIGRATE_STAGES = ['dev', 'prod'] as const;
export type MigrateStage = (typeof MIGRATE_STAGES)[number];

/** Região única do projeto (`tech-env.md`). */
export const MIGRATE_REGION = 'us-east-1';

export class MigrateUsageError extends Error {
  override readonly name = 'MigrateUsageError';
}

function isStage(value: string): value is MigrateStage {
  return (MIGRATE_STAGES as readonly string[]).includes(value);
}

/** Lê `--stage <stage>` ou `--stage=<stage>` dos argumentos do comando. */
export function parseMigrateArgs(argv: readonly string[]): { stage: MigrateStage } {
  let value: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--stage') {
      value = argv[i + 1];
      i += 1;
    } else if (arg?.startsWith('--stage=') === true) {
      value = arg.slice('--stage='.length);
    }
  }
  if (value === undefined || !isStage(value)) {
    throw new MigrateUsageError(
      `Usage: pnpm db:migrate --stage <${MIGRATE_STAGES.join('|')}>. Received: ${value ?? 'nothing'}`,
    );
  }
  return { stage: value };
}

/** Nome do `DataStack` do stage, igual ao de `infra/lib/stage.ts`. */
export function dataStackName(stage: MigrateStage): string {
  return `CardInvoiceEngine-Data-${stage}`;
}

export interface StackOutput {
  OutputKey?: string | undefined;
  OutputValue?: string | undefined;
}

/** Monta a configuração do banco a partir das saídas do `DataStack` (infrastructure-design 3.6). */
export function dbConfigFromOutputs(stackName: string, outputs: readonly StackOutput[]): DbConfig {
  const byKey = new Map(outputs.map((o) => [o.OutputKey, o.OutputValue]));
  const clusterArn = byKey.get('DbClusterArn');
  const secretArn = byKey.get('DbSecretArn');
  const database = byKey.get('DbName');
  const missing = [
    clusterArn ? undefined : 'DbClusterArn',
    secretArn ? undefined : 'DbSecretArn',
    database ? undefined : 'DbName',
  ].filter((k): k is string => k !== undefined);
  if (!clusterArn || !secretArn || !database) {
    throw new MigrateUsageError(`Stack ${stackName} is missing outputs: ${missing.join(', ')}`);
  }
  return { clusterArn, secretArn, database };
}
