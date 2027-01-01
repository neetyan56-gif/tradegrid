import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Each database test file starts its own runtime. All at once, they starve slow computers of CPU.
    fileParallelism: false,
    // Generous because these tests use a real database. A passing test is no slower for it.
    testTimeout: 60_000,
    hookTimeout: 180_000,
    setupFiles: ['tests/clock.ts'],
  },
});
