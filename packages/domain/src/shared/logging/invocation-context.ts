import type { Logger } from './create-logger';

/** Trecho `Root=` da variável `_X_AMZN_TRACE_ID`, ou `undefined` se ela não existir. */
export function traceIdFrom(env: Readonly<Record<string, string | undefined>>): string | undefined {
  const header = env._X_AMZN_TRACE_ID;
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const [key, value] = part.split('=');
    if (key?.trim() === 'Root' && value !== undefined && value.trim() !== '') {
      return value.trim();
    }
  }
  return undefined;
}

/**
 * `Logger` filho de uma invocação, com `requestId` e `traceId` (P10). Chame no início de cada
 * invocação, porque `_X_AMZN_TRACE_ID` muda a cada uma.
 */
export function withInvocationContext(
  logger: Logger,
  context: { awsRequestId: string },
  env: Readonly<Record<string, string | undefined>>,
): Logger {
  const traceId = traceIdFrom(env);
  return logger.child(
    traceId === undefined
      ? { requestId: context.awsRequestId }
      : { requestId: context.awsRequestId, traceId },
  );
}
