import { defineConfig } from 'vitest/config';

// PGlite startup + migrations exceed the 5 s default when turbo runs several test files in parallel.
export default defineConfig({ test: { testTimeout: 60_000, hookTimeout: 120_000 } });
