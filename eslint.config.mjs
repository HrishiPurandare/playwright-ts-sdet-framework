// ESLint flat config. The rules that matter most here are the Playwright ones:
// each catches a way a UI test goes flaky or silently stops testing anything.
import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules/', 'playwright-report/', 'test-results/', 'blob-report/', '.auth/', 'novabank/'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // A promise nobody awaits: the classic "test passed before the click happened".
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  {
    files: ['tests/**/*.ts', 'src/fixtures/**/*.ts'],
    ...playwright.configs['flat/recommended'],
    rules: {
      ...playwright.configs['flat/recommended'].rules,
      'playwright/no-wait-for-timeout': 'error', // fixed sleeps: slow when it's fast, flaky when it's slow
      'playwright/no-focused-test': 'error', // a leftover test.only runs one test and calls it green
      'playwright/no-skipped-test': ['error', { allowConditional: true }],
      'playwright/missing-playwright-await': 'error', // expect(locator).toBeVisible() without await asserts nothing
      'playwright/no-force-option': 'error', // force: true clicks things a user couldn't
      'playwright/no-networkidle': 'error',
      'playwright/prefer-web-first-assertions': 'error', // retrying assertions, not a one-off isVisible()
      'playwright/no-useless-not': 'error',
      'playwright/prefer-to-have-length': 'error',
      'playwright/valid-expect': 'error',
      // Off: it matches on the method name, so the page object's own `transferPage.fill(form)` reads as page.fill().
      'playwright/prefer-locator': 'off',
      // Assertions often live in page objects and helpers here, so tests can look assertion-free.
      'playwright/expect-expect': [
        'error',
        { assertFunctionNames: ['expect*', 'assert*'], assertFunctionPatterns: ['^expect', '^assert'] },
      ],
    },
  },
  {
    files: ['**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
