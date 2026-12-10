/**
 * Arquivo de configuração carregado antes de cada arquivo de teste (LC-11).
 *
 * - Fora do Lambda, a instrumentação do X-Ray não pode gerar erro (NFR-FND-22).
 * - Toda propriedade roda 100 vezes. `FC_SEED` fixa a semente para reproduzir uma falha (NFR-FND-13).
 */
import fc from 'fast-check';
import { fastCheckConfigFromEnv } from './vitest.fast-check';

process.env.AWS_XRAY_CONTEXT_MISSING ??= 'IGNORE_ERROR';

fc.configureGlobal(fastCheckConfigFromEnv(process.env));
