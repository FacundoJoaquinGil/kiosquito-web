import js from '@eslint/js';
import n from 'eslint-plugin-n';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Reglas clave:
 * - Proceso principal, preload y contratos: solo APIs disponibles en Node 16.17
 *   (Electron 22, instalador clásico). Ej.: nada de fetch global, fs.statfs ni structuredClone.
 * - Interfaz: tipos estrictos; el piso de Chromium 108 lo controla tsconfig (lib ES2022).
 */
export default tseslint.config(
  { ignores: ['dist/**', 'release/**', '.stage/**', '.tmp/**', 'node_modules/**', 'runtimes/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/main/**/*.ts', 'src/preload/**/*.ts', 'src/shared/**/*.ts', 'tests/clasico/**/*.ts'],
    plugins: { n },
    languageOptions: { globals: globals.node },
    settings: { node: { version: '>=16.17.0' } },
    rules: {
      'n/no-unsupported-features/node-builtins': 'error',
      'n/no-unsupported-features/es-builtins': 'error',
    },
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['scripts/**/*.{js,mjs,cjs}', '*.config.{mjs,mts}', 'tests/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['scripts/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
