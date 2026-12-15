import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts', 'packages/**/*.integration.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    fileParallelism: false,
    testTimeout: 60000,
    hookTimeout: 60000,
  },
})
