/**
 * `pnpm db:migrate --stage <stage>`: aplica as migrations versionadas pela Data API (padrão P5).
 *
 * Lê os identificadores do banco das saídas do `DataStack` do stage, com as credenciais AWS de
 * quem executa. Não imprime ARNs nem segredos.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/aws-data-api/pg/migrator';
import {
  createCloudFormationClient,
  describeStackOutputs,
} from '../src/shared/aws/cloudformation-client';
import { createDb } from '../src/shared/db';
import {
  MIGRATE_REGION,
  MigrateUsageError,
  dataStackName,
  dbConfigFromOutputs,
  parseMigrateArgs,
} from './migrate-lib';

process.env.AWS_XRAY_CONTEXT_MISSING ??= 'IGNORE_ERROR';
process.env.AWS_REGION ??= MIGRATE_REGION;

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

async function main(): Promise<void> {
  const { stage } = parseMigrateArgs(process.argv.slice(2));

  if (!existsSync(join(migrationsFolder, 'meta', '_journal.json'))) {
    console.log(`Nenhuma migration em ${migrationsFolder}. Nada a aplicar.`);
    return;
  }

  const stackName = dataStackName(stage);
  const cloudFormation = createCloudFormationClient(MIGRATE_REGION);
  const outputs = await describeStackOutputs(cloudFormation, stackName);
  const db = createDb(dbConfigFromOutputs(stackName, outputs));

  console.log(`Aplicando migrations no stack ${stackName}...`);
  await migrate(db, { migrationsFolder });
  console.log('Migrations aplicadas.');
}

main().catch((error: unknown) => {
  if (error instanceof MigrateUsageError) {
    console.error(error.message);
  } else {
    const name = error instanceof Error ? error.name : 'UnknownError';
    console.error(`db:migrate falhou (${name}).`, error instanceof Error ? error.message : '');
  }
  process.exitCode = 1;
});
