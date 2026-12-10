// Configuração do ESLint do monorepo (LC-13). Arquivo de configuração, não é código de produção.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import security from 'eslint-plugin-security';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Pasta única onde clientes do AWS SDK podem ser criados (padrão P2). Caminho relativo à raiz. */
const AWS_CLIENT_FACTORY_FILES = ['packages/domain/src/shared/aws/**/*.ts'];

/** Arquivos de teste e de apoio a testes, que podem importar os dublês (P14). */
const TEST_FILES = ['**/*.test.ts', 'packages/domain/src/shared/testing/**/*.ts'];

const AWS_SDK_PATTERN = {
  group: ['@aws-sdk/client-*'],
  allowTypeImports: true,
  message:
    'Crie clientes do AWS SDK só pelas fábricas de packages/domain/src/shared/aws (padrão P2).',
};

const TESTING_PATTERN = {
  regex: '(^@engine/domain/testing$|(^|/)shared/testing(/|$))',
  message: 'Dublês e geradores de teste só podem ser importados por testes (padrão P15).',
};

/*
 * Regras de fronteira entre módulos de packages/domain (padrão P15, NFR-DMB-18). As expressões só
 * pegam caminhos que sobem de pasta (`../`), para não confundir um módulo com um arquivo de mesmo
 * nome dentro da própria pasta (por exemplo `shared/db/schema/customers.ts`).
 */
const CYCLES_PATTERNS = [
  {
    regex: '^(\\.\\./)+shared/(db|aws|observability|logging|time|ids)(/|$)',
    message: 'cycles é puro: sem banco, AWS, log, relógio nem gerador de ids (CY-10).',
  },
  {
    regex: '^(drizzle-orm|pino|uuid)(/|$)',
    message: 'cycles é puro: sem banco, log nem gerador de ids (CY-10).',
  },
  {
    regex: '^(\\.\\./)+customers(/|$)',
    allowTypeImports: true,
    message: 'cycles só importa tipos de customers (padrão P15).',
  },
];

const CUSTOMERS_PATTERNS = [
  {
    regex: '^(\\.\\./)+(invoices|ledger|cycles)(/|$)',
    message: 'customers não importa outros módulos. Use uma porta em ports.ts (padrão P15).',
  },
];

const SHARED_PATTERNS = [
  {
    regex: '^(\\.\\./)+(customers|cycles|invoices|ledger)(/|$)',
    message: 'shared não importa módulos de domínio (padrão P15).',
  },
];

/** A opção da regra é substituída por inteiro em cada bloco, então cada um repete as comuns. */
function restrictImports(...patterns) {
  return ['error', { patterns: [AWS_SDK_PATTERN, ...patterns] }];
}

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
      '@typescript-eslint/no-restricted-imports': restrictImports(TESTING_PATTERN),
    },
  },
  {
    files: ['packages/domain/src/cycles/**/*.ts'],
    ignores: TEST_FILES,
    rules: {
      '@typescript-eslint/no-restricted-imports': restrictImports(
        TESTING_PATTERN,
        ...CYCLES_PATTERNS,
      ),
    },
  },
  {
    files: ['packages/domain/src/customers/**/*.ts'],
    ignores: TEST_FILES,
    rules: {
      '@typescript-eslint/no-restricted-imports': restrictImports(
        TESTING_PATTERN,
        ...CUSTOMERS_PATTERNS,
      ),
    },
  },
  {
    files: ['packages/domain/src/shared/**/*.ts'],
    ignores: TEST_FILES,
    rules: {
      '@typescript-eslint/no-restricted-imports': restrictImports(
        TESTING_PATTERN,
        ...SHARED_PATTERNS,
      ),
    },
  },
  {
    files: TEST_FILES,
    rules: {
      '@typescript-eslint/no-restricted-imports': restrictImports(),
    },
  },
  {
    // Única pasta que importa valores do AWS SDK. As demais regras de shared continuam valendo.
    files: AWS_CLIENT_FACTORY_FILES,
    ignores: TEST_FILES,
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [TESTING_PATTERN, ...SHARED_PATTERNS] },
      ],
    },
  },
  {
    // Os testes das fábricas montam clientes do SDK para conferir a configuração.
    files: ['packages/domain/src/shared/aws/**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': 'off',
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
