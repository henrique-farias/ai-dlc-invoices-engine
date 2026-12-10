// Fixture do teste de carga do bundle (U2, premissa 10). Carrega o `@engine/domain` inteiro e grava
// uma linha com o `Logger` no carregamento do módulo, para provar que o `pino` empacotado pelo
// esbuild funciona sem `transport`.
import { createLogger } from '@engine/domain';

const logger = createLogger({ base: { stage: 'dev' } });
logger.info({ eventName: 'bundle-load-fixture' });

export const handler = (): Promise<{ ok: boolean }> => Promise.resolve({ ok: true });
