// @ts-check
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'docs/**',
      // Composants shadcn/ui générés (vendored) : mis à jour via la CLI, pas à la main.
      'apps/web/components/ui/**',
      'apps/web/hooks/**',
      'apps/web/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin },
    settings: { next: { rootDir: 'apps/web/' } },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      // shadcn/ui `base-nova` is built on Base UI: Radix and its `asChild` must not come back
      // (v0 often generates them).
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['@radix-ui/*'], message: 'Use Base UI (@base-ui/react).' }] },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="asChild"]',
          message: 'Base UI composes with the `render` prop, not `asChild`.',
        },
        {
          // `no-restricted-imports` only checks static imports.
          selector:
            'ImportExpression:matches([source.value=/^@radix-ui[/]/], [source.quasis.0.value.cooked=/^@radix-ui[/]/])',
          message: 'Use Base UI (@base-ui/react).',
        },
        {
          selector: 'CallExpression[callee.property.name="toFixed"]',
          message: 'Amounts are Cents from the API: format them with formatCents (lib/format.ts).',
        },
      ],
    },
  },
  reactHooks.configs.flat['recommended-latest'],
  {
    files: ['**/*.{js,mjs,cjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
