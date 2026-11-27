import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['e2e/suites/**/*.e2e.{js,jsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', 'src/**'],
    setupFiles: ['./e2e/setup.js'],
    testTimeout: 30000,
    restoreMocks: false,
  },
});
