// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      "prettier/prettier": ["error", { endOfLine: "auto" }],
      // ADR-002: pooled tables + RLS. Schema switching is forbidden.
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='schema']",
          message: 'Model.schema() is forbidden (ADR-002). Use TenantDb / withTenantTransaction.',
        },
        {
          selector: 'Literal[value=/search_path/i], TemplateElement[value.raw=/search_path/i]',
          message: 'search_path switching is forbidden (ADR-002).',
        },
      ],
    },
  },
);
