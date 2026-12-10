import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { SubnetType, type IVpc } from 'aws-cdk-lib/aws-ec2';
import { Grant, type IGrantable } from 'aws-cdk-lib/aws-iam';
import {
  AuroraPostgresEngineVersion,
  ClusterInstance,
  Credentials,
  DatabaseCluster,
  DatabaseClusterEngine,
} from 'aws-cdk-lib/aws-rds';
import type { ISecret } from 'aws-cdk-lib/aws-secretsmanager';
import { Topic } from 'aws-cdk-lib/aws-sns';
import { EmailSubscription } from 'aws-cdk-lib/aws-sns-subscriptions';
import type { Construct } from 'constructs';
import { resourceName, type Stage } from '../stage';

/**
 * Versão do Aurora PostgreSQL, em um só lugar. A Data API em `us-east-1` exige 17.4 ou superior
 * (conferido em 2026-12-10 na tabela de versões da Data API).
 */
export const AURORA_ENGINE_VERSION = AuroraPostgresEngineVersion.VER_17_9;

export const DATABASE_NAME = 'invoices';
export const DATABASE_USER = 'engine_admin';

/** Ações da Data API concedidas por `grantDataApiAccess` (infrastructure-design 3.6). */
export const DATA_API_ACTIONS = [
  'rds-data:ExecuteStatement',
  'rds-data:BatchExecuteStatement',
  'rds-data:BeginTransaction',
  'rds-data:CommitTransaction',
  'rds-data:RollbackTransaction',
] as const;

/** Configuração do banco por `stage` (infrastructure-design 3.1). */
export interface DataStackSettings {
  minCapacity: number;
  maxCapacity: number;
  backupRetentionDays: number;
  deletionProtection: boolean;
  removalPolicy: RemovalPolicy;
}

export function dataStackSettings(stage: Stage): DataStackSettings {
  const isProduction = stage === 'prod';
  return {
    minCapacity: 0.5,
    maxCapacity: 2,
    backupRetentionDays: isProduction ? 7 : 1,
    deletionProtection: isProduction,
    removalPolicy: isProduction ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
  };
}

export interface DataStackProps extends StackProps {
  stage: Stage;
  /**
   * Fornece a VPC no escopo do stack. O `bin/app.ts` usa `Vpc.fromLookup` (VPC padrão), e os
   * testes criam uma VPC na hora. A busca precisa de um stack com conta e região, por isso a VPC
   * chega como função e não como objeto pronto.
   */
  vpc: (scope: Construct) => IVpc;
  /** E-mail opcional assinado no tópico de alertas (`-c alertEmail=...`). */
  alertEmail?: string;
}

/**
 * Aurora PostgreSQL Serverless v2 com Data API, segredo das credenciais e tópico SNS de alertas
 * (LC-05). Sem chave KMS própria (Q4 = C do Infrastructure Design).
 */
export class DataStack extends Stack {
  readonly cluster: DatabaseCluster;
  readonly secret: ISecret;
  readonly alertsTopic: Topic;
  readonly databaseName = DATABASE_NAME;

  constructor(scope: Construct, id: string, props: DataStackProps) {
    super(scope, id, props);
    const settings = dataStackSettings(props.stage);
    const vpc = props.vpc(this);

    this.cluster = new DatabaseCluster(this, 'Cluster', {
      clusterIdentifier: resourceName(props.stage, 'db'),
      engine: DatabaseClusterEngine.auroraPostgres({ version: AURORA_ENGINE_VERSION }),
      writer: ClusterInstance.serverlessV2('Writer', { publiclyAccessible: false }),
      serverlessV2MinCapacity: settings.minCapacity,
      serverlessV2MaxCapacity: settings.maxCapacity,
      enableDataApi: true,
      defaultDatabaseName: DATABASE_NAME,
      credentials: Credentials.fromGeneratedSecret(DATABASE_USER),
      storageEncrypted: true,
      vpc,
      // A VPC padrão só tem sub-redes públicas. O acesso público fica desligado na instância.
      vpcSubnets: { subnetType: SubnetType.PUBLIC },
      backup: { retention: Duration.days(settings.backupRetentionDays) },
      deletionProtection: settings.deletionProtection,
      removalPolicy: settings.removalPolicy,
    });

    const secret = this.cluster.secret;
    if (secret === undefined) {
      throw new Error('DatabaseCluster did not create the credentials secret');
    }
    this.secret = secret;

    this.alertsTopic = new Topic(this, 'AlertsTopic', {
      topicName: resourceName(props.stage, 'alerts'),
    });
    if (props.alertEmail !== undefined && props.alertEmail !== '') {
      this.alertsTopic.addSubscription(new EmailSubscription(props.alertEmail));
    }

    new CfnOutput(this, 'DbClusterArn', { value: this.cluster.clusterArn });
    new CfnOutput(this, 'DbSecretArn', { value: this.secret.secretArn });
    new CfnOutput(this, 'DbName', { value: DATABASE_NAME });
    new CfnOutput(this, 'AlertsTopicArn', { value: this.alertsTopic.topicArn });
  }

  /** Variáveis de ambiente da conexão para as Lambdas (padrão P1). */
  dbEnvironment(): Record<'DB_CLUSTER_ARN' | 'DB_SECRET_ARN' | 'DB_NAME', string> {
    return {
      DB_CLUSTER_ARN: this.cluster.clusterArn,
      DB_SECRET_ARN: this.secret.secretArn,
      DB_NAME: DATABASE_NAME,
    };
  }

  /** Concede à função as ações da Data API no cluster e a leitura do segredo. */
  grantDataApiAccess(grantee: IGrantable): void {
    Grant.addToPrincipal({
      grantee,
      actions: [...DATA_API_ACTIONS],
      resourceArns: [this.cluster.clusterArn],
    });
    Grant.addToPrincipal({
      grantee,
      actions: ['secretsmanager:GetSecretValue'],
      resourceArns: [this.secret.secretArn],
    });
  }
}
