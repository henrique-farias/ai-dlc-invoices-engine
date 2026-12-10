import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

/*
 * Prova que as regras de fronteira do eslint.config.js (padrão P15) disparam. O ESLint roda pela API
 * sobre textos de exemplo, com caminhos virtuais, sem criar arquivos com importação proibida no
 * repositório (premissa 12 do plano). A análise com tipos é desligada só aqui, porque os caminhos
 * não existem no disco.
 */
const ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));
const RULE = '@typescript-eslint/no-restricted-imports';

const eslint = new ESLint({
  cwd: ROOT,
  overrideConfig: [tseslint.configs.disableTypeChecked],
});

async function restricted(filePath: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(`${code}\nexport {};\n`, {
    filePath: `${ROOT}${filePath}`,
  });
  return (result?.messages ?? []).filter((m) => m.ruleId === RULE).length;
}

const CYCLES = 'packages/domain/src/cycles/virtual.ts';
const CUSTOMERS = 'packages/domain/src/customers/virtual.ts';
const SHARED = 'packages/domain/src/shared/pagination/virtual.ts';
const SHARED_AWS = 'packages/domain/src/shared/aws/virtual.ts';
const TESTING = 'packages/domain/src/shared/testing/virtual.ts';
const TEST_FILE = 'packages/domain/src/cycles/virtual.test.ts';
const INFRA = 'infra/lib/virtual.ts';

describe('regras de fronteira (P15)', () => {
  it.each([
    [CYCLES, "import { createDb } from '../shared/db';"],
    [CYCLES, "import { createSystemClock } from '../shared/time';"],
    [CYCLES, "import { createLogger } from '../shared/logging';"],
    [CYCLES, "import { createUuidV7Generator } from '../shared/ids';"],
    [CYCLES, "import { pino } from 'pino';"],
    [CYCLES, "import { eq } from 'drizzle-orm';"],
    [CYCLES, "import { isDueDay } from '../customers/due-day';"],
    [CUSTOMERS, "import { createCycleCalculator } from '../cycles';"],
    [CUSTOMERS, "import { x } from '../invoices/ports';"],
    [CUSTOMERS, "import { x } from '../ledger';"],
    [SHARED, "import { isDueDay } from '../../customers/due-day';"],
    [SHARED_AWS, "import { x } from '../../cycles';"],
    [CUSTOMERS, "import { createInMemoryCustomerStore } from '../shared/testing';"],
    [INFRA, "import { stageArb } from '@engine/domain/testing';"],
    [CUSTOMERS, "import { SQSClient } from '@aws-sdk/client-sqs';"],
  ])('%s recusa: %s', async (filePath, code) => {
    expect(await restricted(filePath, code)).toBe(1);
  });

  it.each([
    [CYCLES, "import type { DueDay } from '../customers/due-day';"],
    [CYCLES, "import { assertIsoDate } from '../shared/values';"],
    [CYCLES, "import { ConfigError } from '../shared/errors';"],
    [CUSTOMERS, "import { isUuid } from '../shared/ids';"],
    [CUSTOMERS, "import type { SQSClient } from '@aws-sdk/client-sqs';"],
    [TESTING, "import type { CustomerRepository } from '../../customers/ports';"],
    [TESTING, "import { isDueDay } from '../../customers/due-day';"],
    [TEST_FILE, "import { isDueDay } from '../customers/due-day';"],
    [TEST_FILE, "import { createInMemoryCustomerStore } from '../shared/testing';"],
    [SHARED_AWS, "import { RDSDataClient } from '@aws-sdk/client-rds-data';"],
  ])('%s permite: %s', async (filePath, code) => {
    expect(await restricted(filePath, code)).toBe(0);
  });
});
