import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import { Architecture, Runtime, Tracing } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { lambdaBundling } from '../bundling';
import { resourceName, type Stage } from '../stage';

/** Valores padrão das Lambdas. Cada unidade ajusta pela propriedade quando precisar. */
export const ENGINE_FUNCTION_DEFAULTS = {
  memorySize: 512,
  timeout: Duration.seconds(10),
  logRetention: RetentionDays.ONE_WEEK,
} as const;

export interface EngineFunctionProps {
  stage: Stage;
  /** Sufixo do nome: a função se chama `card-invoice-engine-<stage>-<name>`. */
  name: string;
  /** Caminho absoluto do módulo de entrada (ver `lambdaEntries`). */
  entry: string;
  /** Nome do export do handler. Padrão `handler`. */
  handler?: string;
  environment?: Record<string, string>;
  memorySize?: number;
  timeout?: Duration;
}

/**
 * Construct comum de Lambda (LC-01, padrão P3): `nodejs22.x`, `arm64`, ESM, rastreamento ativo
 * do X-Ray, grupo de logs com 7 dias de retenção e uma role própria, sem permissões extras.
 * Cada stack concede só o que a função usa.
 */
export class EngineFunction extends Construct {
  readonly function: NodejsFunction;
  readonly logGroup: LogGroup;

  constructor(scope: Construct, id: string, props: EngineFunctionProps) {
    super(scope, id);
    const functionName = resourceName(props.stage, props.name);

    this.logGroup = new LogGroup(this, 'LogGroup', {
      logGroupName: `/aws/lambda/${functionName}`,
      retention: ENGINE_FUNCTION_DEFAULTS.logRetention,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.function = new NodejsFunction(this, 'Function', {
      functionName,
      entry: props.entry,
      handler: props.handler ?? 'handler',
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      tracing: Tracing.ACTIVE,
      logGroup: this.logGroup,
      memorySize: props.memorySize ?? ENGINE_FUNCTION_DEFAULTS.memorySize,
      timeout: props.timeout ?? ENGINE_FUNCTION_DEFAULTS.timeout,
      bundling: lambdaBundling,
      environment: {
        ...props.environment,
        NODE_OPTIONS: '--enable-source-maps',
      },
    });
  }
}
