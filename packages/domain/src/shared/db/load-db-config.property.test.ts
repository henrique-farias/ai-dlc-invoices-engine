import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { ConfigError } from '../errors';
import {
  blankStringArb,
  clusterArnArb,
  databaseNameArb,
  envVarNameArb,
  secretArnArb,
} from '../testing/generators';
import { DB_ENV_VARS, loadDbConfig } from './load-db-config';

const REQUIRED = [DB_ENV_VARS.clusterArn, DB_ENV_VARS.secretArn, DB_ENV_VARS.database] as const;

const validEnvArb = fc.record({
  DB_CLUSTER_ARN: clusterArnArb(),
  DB_SECRET_ARN: secretArnArb(),
  DB_NAME: databaseNameArb(),
});

/** Variáveis extras que não podem interferir no resultado. */
const extraEnvArb = fc.dictionary(
  envVarNameArb().filter((name) => !(REQUIRED as readonly string[]).includes(name)),
  fc.string(),
);

/** Cada variável pode ficar presente, ausente ou vazia. */
const presenceArb = fc.tuple(
  fc.constantFrom('present', 'absent', 'blank'),
  fc.constantFrom('present', 'absent', 'blank'),
  fc.constantFrom('present', 'absent', 'blank'),
);

test.prop([validEnvArb, extraEnvArb])(
  'with the three variables, the config mirrors them exactly',
  (env, extra) => {
    expect(loadDbConfig({ ...extra, ...env })).toEqual({
      clusterArn: env.DB_CLUSTER_ARN,
      secretArn: env.DB_SECRET_ARN,
      database: env.DB_NAME,
    });
  },
);

test.prop([validEnvArb, presenceArb, blankStringArb()])(
  'the error names exactly the missing variables and never prints a value',
  (env, presence, blank) => {
    fc.pre(presence.some((p) => p !== 'present'));
    const input: Record<string, string> = {};
    const expectedMissing: string[] = [];
    REQUIRED.forEach((name, i) => {
      const state = presence[i];
      if (state === 'present') input[name] = env[name];
      else if (state === 'blank') input[name] = blank;
      if (state !== 'present') expectedMissing.push(name);
    });

    let caught: unknown;
    try {
      loadDbConfig(input);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    const configError = caught as ConfigError;
    expect(configError.missing).toEqual(expectedMissing);
    // A mensagem é formada só pelos nomes, então nenhum valor recebido pode aparecer nela.
    expect(configError.message).toBe(
      `Missing database environment variables: ${expectedMissing.join(', ')}`,
    );
  },
);
