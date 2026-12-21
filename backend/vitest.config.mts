import { defineConfig } from 'vitest/config';
import { buildTestEnv } from './test/test-env.js';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    env: buildTestEnv(),
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Files run in parallel; each test builds its own firms so data never collides.
    maxWorkers: 4,
  },
});
