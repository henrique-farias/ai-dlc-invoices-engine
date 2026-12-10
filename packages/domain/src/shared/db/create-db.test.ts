import { afterEach, describe, expect, it } from 'vitest';
import { ConfigError } from '../errors';
import { createDb, resetDbCacheForTesting } from './create-db';

const CONFIG = {
  clusterArn: 'arn:aws:rds:us-east-1:123456789012:cluster:card-invoice-engine-dev-db',
  secretArn: 'arn:aws:secretsmanager:us-east-1:123456789012:secret:db-AbCdEf',
  database: 'invoices',
};

describe('createDb', () => {
  afterEach(() => {
    resetDbCacheForTesting();
  });

  it('reuses the same instance for the same configuration', () => {
    expect(createDb(CONFIG)).toBe(createDb({ ...CONFIG }));
  });

  it('creates a new instance when the configuration changes', () => {
    const first = createDb(CONFIG);
    expect(createDb({ ...CONFIG, database: 'other' })).not.toBe(first);
  });

  it('reads the environment only when called without a configuration', () => {
    const saved = { ...process.env };
    try {
      delete process.env.DB_CLUSTER_ARN;
      delete process.env.DB_SECRET_ARN;
      delete process.env.DB_NAME;
      expect(() => createDb()).toThrow(ConfigError);

      process.env.DB_CLUSTER_ARN = CONFIG.clusterArn;
      process.env.DB_SECRET_ARN = CONFIG.secretArn;
      process.env.DB_NAME = CONFIG.database;
      expect(createDb()).toBe(createDb(CONFIG));
    } finally {
      process.env = saved;
    }
  });
});
