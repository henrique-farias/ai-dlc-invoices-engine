/**
 * App do CDK. Uso: `pnpm --filter @engine/infra cdk synth -c stage=dev`.
 * A conta vem de `CDK_DEFAULT_ACCOUNT`, e a VPC padrão vem do `cdk.context.json` versionado.
 */
import { App, Tags } from 'aws-cdk-lib';
import { Vpc } from 'aws-cdk-lib/aws-ec2';
import { DataStack } from '../lib/stacks/data-stack';
import { DEPLOY_REGION, PROJECT_NAME, resolveStage, stackName } from '../lib/stage';

const app = new App();
const stage = resolveStage(app);

const account = process.env.CDK_DEFAULT_ACCOUNT;
if (account === undefined || account === '') {
  throw new Error(
    'CDK_DEFAULT_ACCOUNT is not set. Export the AWS account id (locally or as a repository variable in CI).',
  );
}
const env = { account, region: DEPLOY_REGION };

Tags.of(app).add('Project', PROJECT_NAME);
Tags.of(app).add('Stage', stage);

const alertEmail: unknown = app.node.tryGetContext('alertEmail');

const data = new DataStack(app, 'Data', {
  stackName: stackName('Data', stage),
  env,
  stage,
  vpc: (scope) => Vpc.fromLookup(scope, 'DefaultVpc', { isDefault: true }),
  ...(typeof alertEmail === 'string' ? { alertEmail } : {}),
});
Tags.of(data).add('Unit', 'foundation');
