import AWSXRay from 'aws-xray-sdk-core';

type Env = Readonly<Record<string, string | undefined>>;

/** Opções de repetição comuns a todos os clientes do AWS SDK (padrão P1). */
export const AWS_CLIENT_RETRY = { retryMode: 'standard', maxAttempts: 3 } as const;

/** Verdadeiro dentro do Lambda, onde o runtime define `AWS_LAMBDA_FUNCTION_NAME`. */
export function isLambdaRuntime(env: Env = process.env): boolean {
  const name = env.AWS_LAMBDA_FUNCTION_NAME;
  return name !== undefined && name !== '';
}

/**
 * Envolve o cliente com o X-Ray dentro do Lambda. Fora dele (testes, CLI, scripts),
 * devolve o cliente puro (padrão P2, NFR-FND-21 e NFR-FND-22).
 */
export function instrumentAwsClient<T extends Parameters<typeof AWSXRay.captureAWSv3Client>[0]>(
  client: T,
  env: Env = process.env,
): T {
  return isLambdaRuntime(env) ? AWSXRay.captureAWSv3Client(client) : client;
}
