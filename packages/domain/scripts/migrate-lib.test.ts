import { describe, expect, it } from 'vitest';
import {
  MigrateUsageError,
  dataStackName,
  dbConfigFromOutputs,
  parseMigrateArgs,
} from './migrate-lib';

describe('parseMigrateArgs', () => {
  it.each([
    [['--stage', 'dev'], 'dev'],
    [['--stage=prod'], 'prod'],
    [['--', '--stage', 'dev'], 'dev'],
  ])('reads the stage from %j', (argv, stage) => {
    expect(parseMigrateArgs(argv)).toEqual({ stage });
  });

  it.each([[[]], [['--stage']], [['--stage', 'qa']], [['dev']]])(
    'rejects %j with the usage message',
    (argv) => {
      expect(() => parseMigrateArgs(argv)).toThrow(MigrateUsageError);
      expect(() => parseMigrateArgs(argv)).toThrow(/pnpm db:migrate --stage <dev\|prod>/);
    },
  );
});

describe('dataStackName', () => {
  it('follows the CardInvoiceEngine-<Unit>-<stage> convention', () => {
    expect(dataStackName('dev')).toBe('CardInvoiceEngine-Data-dev');
  });
});

describe('dbConfigFromOutputs', () => {
  const outputs = [
    { OutputKey: 'DbClusterArn', OutputValue: 'arn:aws:rds:us-east-1:1:cluster:db' },
    { OutputKey: 'DbSecretArn', OutputValue: 'arn:aws:secretsmanager:us-east-1:1:secret:s' },
    { OutputKey: 'DbName', OutputValue: 'invoices' },
    { OutputKey: 'AlertsTopicArn', OutputValue: 'arn:aws:sns:us-east-1:1:alerts' },
  ];

  it('maps the DataStack outputs to the database config', () => {
    expect(dbConfigFromOutputs('stack', outputs)).toEqual({
      clusterArn: 'arn:aws:rds:us-east-1:1:cluster:db',
      secretArn: 'arn:aws:secretsmanager:us-east-1:1:secret:s',
      database: 'invoices',
    });
  });

  it('names the missing outputs without printing values', () => {
    expect(() => dbConfigFromOutputs('CardInvoiceEngine-Data-dev', outputs.slice(2))).toThrow(
      'Stack CardInvoiceEngine-Data-dev is missing outputs: DbClusterArn, DbSecretArn',
    );
  });
});
