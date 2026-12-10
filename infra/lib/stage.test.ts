import { App } from 'aws-cdk-lib';
import { describe, expect, it } from 'vitest';
import {
  StageError,
  resolveStage,
  resourceName,
  resourcePrefix,
  ssmPrefix,
  stackName,
  stageConfig,
} from './stage';

describe('resolveStage', () => {
  it.each(['dev', 'prod'])('accepts the stage "%s" from the context', (stage) => {
    expect(resolveStage(new App({ context: { stage } }))).toBe(stage);
  });

  it('fails without a stage', () => {
    expect(() => resolveStage(new App())).toThrow(StageError);
  });

  it('fails with an unknown stage and shows the accepted values', () => {
    expect(() => resolveStage(new App({ context: { stage: 'qa' } }))).toThrow(
      'Invalid stage "qa". Use -c stage=dev|prod',
    );
  });
});

describe('naming conventions', () => {
  it('builds names from the card-invoice-engine-<stage> prefix', () => {
    expect(resourcePrefix('dev')).toBe('card-invoice-engine-dev');
    expect(resourceName('dev', 'db')).toBe('card-invoice-engine-dev-db');
    expect(resourceName('prod', 'alerts')).toBe('card-invoice-engine-prod-alerts');
  });

  it('builds stack names as CardInvoiceEngine-<Unit>-<stage>', () => {
    expect(stackName('Data', 'dev')).toBe('CardInvoiceEngine-Data-dev');
    expect(stackName('QueryApi', 'prod')).toBe('CardInvoiceEngine-QueryApi-prod');
  });

  it('builds the SSM prefix', () => {
    expect(ssmPrefix('dev')).toBe('/card-invoice-engine/dev/');
  });

  it('marks only prod as production', () => {
    expect(stageConfig('dev')).toEqual({
      stage: 'dev',
      isProduction: false,
      prefix: 'card-invoice-engine-dev',
    });
    expect(stageConfig('prod').isProduction).toBe(true);
  });
});
