import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Usa los alias de tsconfig.json (`@/` apunta a `src/`).
    tsconfigPaths: true,
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unitarias',
          include: ['tests/unitarias/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integracion',
          include: ['tests/integracion/**/*.test.ts'],
        },
      },
    ],
  },
});
