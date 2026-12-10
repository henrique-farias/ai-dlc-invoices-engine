// Fixture do teste de carga do bundle (P4). Importa o `aws-xray-sdk-core`, que é CommonJS e usa
// `require` em tempo de execução, para exercer o risco R1 com o formato ESM.
import AWSXRay from 'aws-xray-sdk-core';

export const handler = (): Promise<{ ok: boolean }> =>
  Promise.resolve({ ok: typeof AWSXRay.captureAWSv3Client === 'function' });
