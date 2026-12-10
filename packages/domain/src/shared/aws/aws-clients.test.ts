import { RDSDataClient } from '@aws-sdk/client-rds-data';
import { CloudFormationClient } from '@aws-sdk/client-cloudformation';
import { afterEach, describe, expect, it, vi } from 'vitest';

const capture = vi.hoisted(() => vi.fn(<T>(client: T): T => client));

vi.mock('aws-xray-sdk-core', () => ({
  default: { captureAWSv3Client: capture },
}));

const { createRdsDataClient } = await import('./rds-data-client');
const { createCloudFormationClient, describeStackOutputs } =
  await import('./cloudformation-client');
const { instrumentAwsClient, isLambdaRuntime } = await import('./runtime');

describe('isLambdaRuntime', () => {
  it('detects the Lambda runtime by AWS_LAMBDA_FUNCTION_NAME', () => {
    expect(isLambdaRuntime({ AWS_LAMBDA_FUNCTION_NAME: 'card-invoice-engine-dev-api' })).toBe(true);
    expect(isLambdaRuntime({ AWS_LAMBDA_FUNCTION_NAME: '' })).toBe(false);
    expect(isLambdaRuntime({})).toBe(false);
  });
});

describe('AWS client factories', () => {
  afterEach(() => {
    capture.mockClear();
    vi.unstubAllEnvs();
  });

  it('returns the plain client outside Lambda', () => {
    vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', '');

    const client = createRdsDataClient();

    expect(client).toBeInstanceOf(RDSDataClient);
    expect(capture).not.toHaveBeenCalled();
  });

  it('wraps the client with captureAWSv3Client inside Lambda', () => {
    vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'card-invoice-engine-dev-consumer');

    const client = createRdsDataClient();

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(client);
  });

  it('uses the standard retry mode with 3 attempts', async () => {
    const client = createRdsDataClient();

    expect(await client.config.retryStrategy()).toMatchObject({ mode: 'standard' });
    expect(await client.config.maxAttempts()).toBe(3);
  });

  it('instrumentAwsClient honours the environment it receives', () => {
    const client = new RDSDataClient({});
    instrumentAwsClient(client, {});
    expect(capture).not.toHaveBeenCalled();
    instrumentAwsClient(client, { AWS_LAMBDA_FUNCTION_NAME: 'fn' });
    expect(capture).toHaveBeenCalledWith(client);
  });

  it('creates the CloudFormation client for the given region, without instrumentation', async () => {
    vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'fn');

    const client = createCloudFormationClient('us-east-1');

    expect(client).toBeInstanceOf(CloudFormationClient);
    expect(await client.config.region()).toBe('us-east-1');
    expect(capture).not.toHaveBeenCalled();
  });

  it('describeStackOutputs returns the outputs of the stack, or an empty list', async () => {
    const client = createCloudFormationClient('us-east-1');
    const outputs = [{ OutputKey: 'DbName', OutputValue: 'invoices' }];
    // `send` tem sobrecargas com callback; o teste só usa a forma com Promise.
    const send = vi
      .spyOn(client, 'send')
      .mockResolvedValueOnce({ Stacks: [{ Outputs: outputs }] } as never)
      .mockResolvedValueOnce({ Stacks: [] } as never);

    expect(await describeStackOutputs(client, 'CardInvoiceEngine-Data-dev')).toEqual(outputs);
    expect(await describeStackOutputs(client, 'CardInvoiceEngine-Data-dev')).toEqual([]);
    expect(send.mock.calls[0]?.[0].input).toEqual({ StackName: 'CardInvoiceEngine-Data-dev' });
  });
});
