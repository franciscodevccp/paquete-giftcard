import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Reglas con información de tipos: una promesa sin esperar puede dejar una escritura de la
    // bitácora o de una transacción fuera de control (docs/07-arquitectura-y-stack.md, «Transacciones»).
    files: ['**/*.{ts,tsx,mts,cts}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  globalIgnores([
    // Ignorados por defecto en eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    // Generados por las herramientas del proyecto:
    'src/generated/**',
    'dist/**',
    'playwright-report/**',
    'test-results/**',
    // Copias de trabajo de las sesiones en paralelo: cada una se revisa en su propia carpeta.
    '.claude/worktrees/**',
  ]),
]);
