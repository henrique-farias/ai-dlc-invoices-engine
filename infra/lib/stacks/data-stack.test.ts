import { App, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { Vpc } from 'aws-cdk-lib/aws-ec2';
import { Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { describe, expect, it } from 'vitest';
import type { Stage } from '../stage';
import { DATA_API_ACTIONS, DataStack } from './data-stack';

const ENV = { account: '123456789012', region: 'us-east-1' };

function build(stage: Stage, alertEmail?: string): { stack: DataStack; template: Template } {
  const app = new App();
  const stack = new DataStack(app, `Data-${stage}`, {
    env: ENV,
    stage,
    vpc: (scope) => new Vpc(scope, 'TestVpc', { maxAzs: 2, natGateways: 0 }),
    ...(alertEmail === undefined ? {} : { alertEmail }),
  });
  return { stack, template: Template.fromStack(stack) };
}

describe('DataStack (dev)', () => {
  const { template } = build('dev');

  it('creates Aurora PostgreSQL 17 with the Data API and the invoices database', () => {
    template.hasResourceProperties('AWS::RDS::DBCluster', {
      DBClusterIdentifier: 'card-invoice-engine-dev-db',
      Engine: 'aurora-postgresql',
      EngineVersion: Match.stringLikeRegexp('^17\\.'),
      EnableHttpEndpoint: true,
      DatabaseName: 'invoices',
      StorageEncrypted: true,
      ServerlessV2ScalingConfiguration: { MinCapacity: 0.5, MaxCapacity: 2 },
      BackupRetentionPeriod: 1,
      DeletionProtection: false,
    });
  });

  it('uses the AWS managed key (no own KMS key)', () => {
    template.resourceCountIs('AWS::KMS::Key', 0);
    const clusters = template.findResources('AWS::RDS::DBCluster');
    const props = Object.values(clusters)[0]?.Properties as Record<string, unknown>;
    expect(props.KmsKeyId).toBeUndefined();
  });

  it('keeps the writer instance private', () => {
    template.resourceCountIs('AWS::RDS::DBInstance', 1);
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      DBInstanceClass: 'db.serverless',
      PubliclyAccessible: false,
    });
  });

  it('opens no inbound rule on the database security group', () => {
    const groups = template.findResources('AWS::EC2::SecurityGroup');
    for (const group of Object.values(groups)) {
      expect((group.Properties as Record<string, unknown>).SecurityGroupIngress).toBeUndefined();
    }
    template.resourceCountIs('AWS::EC2::SecurityGroupIngress', 0);
  });

  it('deletes the cluster with the stack, without a final snapshot', () => {
    template.hasResource('AWS::RDS::DBCluster', {
      DeletionPolicy: 'Delete',
      UpdateReplacePolicy: 'Delete',
    });
  });

  it('generates the engine_admin secret without rotation', () => {
    template.hasResourceProperties('AWS::SecretsManager::Secret', {
      GenerateSecretString: Match.objectLike({
        SecretStringTemplate: JSON.stringify({ username: 'engine_admin' }),
      }),
    });
    template.resourceCountIs('AWS::SecretsManager::RotationSchedule', 0);
  });

  it('creates the alerts topic without its own encryption and without subscribers', () => {
    template.hasResourceProperties('AWS::SNS::Topic', {
      TopicName: 'card-invoice-engine-dev-alerts',
      KmsMasterKeyId: Match.absent(),
    });
    template.resourceCountIs('AWS::SNS::Subscription', 0);
  });

  it('exposes the outputs used by db:migrate and the next units', () => {
    const outputs = template.findOutputs('*');
    expect(Object.keys(outputs).sort()).toEqual([
      'AlertsTopicArn',
      'DbClusterArn',
      'DbName',
      'DbSecretArn',
    ]);
    template.hasOutput('DbName', { Value: 'invoices' });
  });
});

describe('DataStack (prod)', () => {
  const { template } = build('prod');

  it('protects the cluster against deletion and keeps 7 days of backup', () => {
    template.hasResourceProperties('AWS::RDS::DBCluster', {
      DBClusterIdentifier: 'card-invoice-engine-prod-db',
      BackupRetentionPeriod: 7,
      DeletionProtection: true,
    });
    template.hasResource('AWS::RDS::DBCluster', { DeletionPolicy: 'Retain' });
  });
});

describe('DataStack options', () => {
  it('subscribes the alert e-mail when given', () => {
    build('dev', 'ops@example.com').template.hasResourceProperties('AWS::SNS::Subscription', {
      Protocol: 'email',
      Endpoint: 'ops@example.com',
    });
  });

  it('dbEnvironment gives the three connection variables', () => {
    const { stack } = build('dev');
    expect(Object.keys(stack.dbEnvironment()).sort()).toEqual([
      'DB_CLUSTER_ARN',
      'DB_NAME',
      'DB_SECRET_ARN',
    ]);
    expect(stack.dbEnvironment().DB_NAME).toBe('invoices');
  });

  it('grantDataApiAccess grants the Data API actions and reading the secret only', () => {
    const app = new App();
    const data = new DataStack(app, 'Data', {
      env: ENV,
      stage: 'dev',
      vpc: (scope) => new Vpc(scope, 'TestVpc', { maxAzs: 2, natGateways: 0 }),
    });
    const consumerStack = new Stack(app, 'Consumer', { env: ENV });
    const role = new Role(consumerStack, 'Role', {
      assumedBy: new ServicePrincipal('lambda.amazonaws.com'),
    });

    data.grantDataApiAccess(role);

    Template.fromStack(consumerStack).hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: [
          Match.objectLike({ Action: [...DATA_API_ACTIONS], Effect: 'Allow' }),
          Match.objectLike({ Action: 'secretsmanager:GetSecretValue', Effect: 'Allow' }),
        ],
      },
    });
  });
});
