import { defineConfig } from 'vite';

// base './' lets the built game run from any folder on any static host.
export default defineConfig({
  base: './',
  build: {
    target: 'es2019',
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
} as any);
