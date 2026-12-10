import {
  CloudFormationClient,
  DescribeStacksCommand,
  type Output,
} from '@aws-sdk/client-cloudformation';
import { AWS_CLIENT_RETRY } from './runtime';

/**
 * Cliente do CloudFormation para o comando `db:migrate`, que lê as saídas do `DataStack`.
 * Roda fora do Lambda, então não recebe a instrumentação do X-Ray.
 */
export function createCloudFormationClient(region: string): CloudFormationClient {
  return new CloudFormationClient({ ...AWS_CLIENT_RETRY, region });
}

/** Saídas de um stack. Lista vazia se o stack não tiver saídas. */
export async function describeStackOutputs(
  client: CloudFormationClient,
  stackName: string,
): Promise<Output[]> {
  const result = await client.send(new DescribeStacksCommand({ StackName: stackName }));
  return result.Stacks?.[0]?.Outputs ?? [];
}
