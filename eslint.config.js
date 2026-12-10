// Configuração do ESLint do monorepo (LC-13). Arquivo de configuração, não é código de produção.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import security from 'eslint-plugin-security';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Pasta única onde clientes do AWS SDK podem ser criados (padrão P2). Caminho relativo à raiz. */
const AWS_CLIENT_FACTORY_FILES = ['packages/domain/src/shared/aws/**/*.ts'];

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/coverage/**',
      '**/cdk.out/**',
      '**/dist/**',
      '**/.turbo/**',
      '**/drizzle/meta/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  security.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@aws-sdk/client-*'],
              allowTypeImports: true,
              message:
                'Crie clientes do AWS SDK só pelas fábricas de packages/domain/src/shared/aws (padrão P2).',
            },
          ],
        },
      ],
    },
  },
  {
    files: AWS_CLIENT_FACTORY_FILES,
    rules: {
      '@typescript-eslint/no-restricted-imports': 'off',
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
