import path from 'path';
import { fileURLToPath } from 'url';
import baseConfig from '../../eslint.base.config.mjs';
import { commonConfig } from '../../eslint.shared.mjs';
import nodePlugin from 'eslint-plugin-n';
import redosPlugin from 'eslint-plugin-redos-detector';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default commonConfig([
  // Nest's default `test/` e2e stubs are not in tsconfig `include` (src only).
  {
    ignores: ['test/**'],
  },
  // Tsconfig path from this config file so CI and local cwd both resolve correctly
  {
    settings: {
      'import/resolver': {
        typescript: {
          alwaysTryTypes: true,
          project: path.join(__dirname, 'tsconfig.json'),
        },
      },
    },
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: __dirname,
      },
    },
  },
  nodePlugin.configs['flat/recommended'],
  {
    plugins: {
      'redos-detector': redosPlugin,
    },
    settings: {
      n: {
        // Node.js version the server runs on (Docker images and CI use Node 22): global fetch is stable there
        version: '22.0.0',
      },
    },
    rules: {
      'redos-detector/no-unsafe-regex': 'error',
      '@typescript-eslint/no-base-to-string': 'off',
      'n/no-missing-import': 'off',
      'n/no-extraneous-import': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
]);
