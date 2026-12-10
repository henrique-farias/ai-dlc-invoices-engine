import type { App } from 'aws-cdk-lib';

/** Stages aceitos pelo CDK (NFR-FND-01). Só o `dev` é implantado. */
export const STAGES = ['dev', 'prod'] as const;
export type Stage = (typeof STAGES)[number];

/** Região única do projeto (`tech-env.md`). */
export const DEPLOY_REGION = 'us-east-1';

/** Nome do projeto, usado no prefixo dos recursos e nas etiquetas. */
export const PROJECT_NAME = 'card-invoice-engine';

/** Unidades com stack próprio (Q7 = A do Application Design). */
export type StackUnit = 'Data' | 'Ingestion' | 'Closing' | 'QueryApi' | 'Web' | 'Simulator';

export class StageError extends Error {
  override readonly name = 'StageError';
}

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value);
}

/** Valida um valor de `stage`. Qualquer coisa fora de `dev` e `prod` falha. */
export function parseStage(value: unknown): Stage {
  if (!isStage(value)) {
    const shown = typeof value === 'string' ? JSON.stringify(value) : `(${typeof value})`;
    throw new StageError(`Invalid stage ${shown}. Use -c stage=${STAGES.join('|')}`);
  }
  return value;
}

/** Lê o `stage` do contexto do CDK (`-c stage=...` ou `cdk.json`). */
export function resolveStage(app: App): Stage {
  return parseStage(app.node.tryGetContext('stage'));
}

/** Prefixo dos nomes de recursos: `card-invoice-engine-<stage>`. Dois stages nunca colidem. */
export function resourcePrefix(stage: Stage): string {
  return `${PROJECT_NAME}-${stage}`;
}

/** Nome de recurso no padrão `card-invoice-engine-<stage>-<sufixo>`. */
export function resourceName(stage: Stage, suffix: string): string {
  return `${resourcePrefix(stage)}-${suffix}`;
}

/** Nome de stack no padrão `CardInvoiceEngine-<Unidade>-<stage>`. */
export function stackName(unit: StackUnit, stage: Stage): string {
  return `CardInvoiceEngine-${unit}-${stage}`;
}

/** Prefixo dos parâmetros do SSM das unidades seguintes. */
export function ssmPrefix(stage: Stage): string {
  return `/${PROJECT_NAME}/${stage}/`;
}

/** Configuração derivada do `stage` (LC-04). */
export interface StageConfig {
  stage: Stage;
  isProduction: boolean;
  prefix: string;
}

export function stageConfig(stage: Stage): StageConfig {
  return { stage, isProduction: stage === 'prod', prefix: resourcePrefix(stage) };
}
