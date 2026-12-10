import { describe, expect, it } from 'vitest';
import { ConfigError } from '../errors';
import { loadDbConfig } from './load-db-config';

const VALID_ENV = {
  DB_CLUSTER_ARN: 'arn:aws:rds:us-east-1:123456789012:cluster:card-invoice-engine-dev-db',
  DB_SECRET_ARN: 'arn:aws:secretsmanager:us-east-1:123456789012:secret:db-AbCdEf',
  DB_NAME: 'invoices',
};

describe('loadDbConfig', () => {
  it('returns the three identifiers when all variables are present', () => {
    expect(loadDbConfig(VALID_ENV)).toEqual({
      clusterArn: VALID_ENV.DB_CLUSTER_ARN,
      secretArn: VALID_ENV.DB_SECRET_ARN,
      database: 'invoices',
    });
  });

  it('lists every missing variable, in a fixed order', () => {
    expect(() => loadDbConfig({})).toThrow(
      expect.objectContaining({
        name: 'ConfigError',
        message: 'Missing database environment variables: DB_CLUSTER_ARN, DB_SECRET_ARN, DB_NAME',
        missing: ['DB_CLUSTER_ARN', 'DB_SECRET_ARN', 'DB_NAME'],
      }),
    );
  });

  it('treats blank values as missing', () => {
    try {
      loadDbConfig({ ...VALID_ENV, DB_NAME: '   ' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).missing).toEqual(['DB_NAME']);
      expect((error as ConfigError).name).toBe('ConfigError');
    }
  });

  it('does not print the values of the variables that are present', () => {
    expect(() => loadDbConfig({ DB_CLUSTER_ARN: VALID_ENV.DB_CLUSTER_ARN })).toThrow(
      /^Missing database environment variables: DB_SECRET_ARN, DB_NAME$/,
    );
  });
});
