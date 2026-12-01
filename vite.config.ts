import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/prep-app/',
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
