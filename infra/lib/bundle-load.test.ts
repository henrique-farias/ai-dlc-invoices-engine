/**
 * Teste de carga do bundle (LC-03, padrão P4). Empacota cada entrada de Lambda com as mesmas opções
 * do `NodejsFunction` e carrega o arquivo em um processo `node` separado. Um erro de `require`
 * dinâmico (risco R1) aparece aqui, e não só na AWS.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { afterAll, describe, expect, it } from 'vitest';
import { esbuildOptionsForLambda } from './bundling';
import { lambdaEntries, repoPath, type LambdaEntry } from './lambda-entries';

const fixture: LambdaEntry = {
  id: 'bundle-load-fixture',
  unit: 'foundation',
  entry: repoPath('infra/lib/fixtures/hello-handler.ts'),
};

/** Carrega o `@engine/domain` e grava uma linha com o `Logger` (pino) no carregamento (U2). */
const loggerFixture: LambdaEntry = {
  id: 'bundle-load-logger-fixture',
  unit: 'domain-base',
  entry: repoPath('infra/lib/fixtures/logger-handler.ts'),
};

const outDir = mkdtempSync(join(tmpdir(), 'engine-bundle-'));

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

const LOADER = `
const mod = await import(process.argv[1]);
if (typeof mod.handler !== 'function') {
  console.error('handler export missing');
  process.exit(2);
}
`;

describe.each([fixture, loggerFixture, ...lambdaEntries])('bundle of $id', (entry) => {
  it('loads with node and exports handler', async () => {
    const outfile = join(outDir, entry.id, 'index.mjs');
    await build({
      ...esbuildOptionsForLambda(),
      entryPoints: [entry.entry],
      outfile,
      logLevel: 'silent',
    });

    const run = (): string =>
      execFileSync(
        process.execPath,
        ['--input-type=module', '-e', LOADER, pathToFileURL(outfile).href],
        {
          encoding: 'utf8',
          env: { PATH: process.env.PATH, AWS_XRAY_CONTEXT_MISSING: 'IGNORE_ERROR' },
        },
      );

    expect(run).not.toThrow();
  });
});
